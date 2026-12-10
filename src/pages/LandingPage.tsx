import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Eye, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { PublicNavbar } from '../layouts/AppLayout.tsx';
import { Button, ItemImage } from '../components/ui/Primitives.tsx';
import { fetchPublicStats } from '../services/api.ts';

interface WalkthroughScenario {
  id: string;
  label: string;
  lostTitle: string;
  foundTitle: string;
  image: string;
  category: string;
  city: string;
  timeDelta: string;
  score: number;
  confidence: string;
  extractedAttributes: string[];
  explanation: string;
}

const ARCHITECTURE_SCENARIOS: WalkthroughScenario[] = [
  {
    id: 'headphones',
    label: 'Wireless Headphones',
    lostTitle: 'Matte Black Over-Ear Wireless Headphones',
    foundTitle: 'Black Studio Bluetooth Headphones (B-Logo)',
    image: '/src/assets/images/showcase_headphones_1796905492861.jpg',
    category: 'Electronics',
    city: 'Seattle',
    timeDelta: '4 hours apart',
    score: 91,
    confidence: 'Strong match',
    extractedAttributes: ['Matte obsidian earcups', 'Brushed metal hinges', 'Over-ear acoustic foam'],
    explanation:
      'Vision Detective identified metallic hinge geometry and matte obsidian finish matching the lost description submitted near Pike Transit Hub.',
  },
  {
    id: 'wallet',
    label: 'Wallet & Titanium Key',
    lostTitle: 'Dark Leather Cardholder & Titanium Key Fob',
    foundTitle: 'Brown/Black Slim Wallet with Brass Key',
    image: '/src/assets/images/showcase_keys_wallet_1796905493439.jpg',
    category: 'Wallets & Keys',
    city: 'Austin',
    timeDelta: '9 hours apart',
    score: 86,
    confidence: 'Strong match',
    extractedAttributes: ['Full-grain dark leather', 'Anodized titanium fob', 'Brass Schlage house key'],
    explanation:
      'Deterministic location filter confirmed downtown Austin overlap, while semantic matching linked the cardholder stitching and titanium key tag.',
  },
  {
    id: 'laptop',
    label: 'Graphite Laptop Sleeve',
    lostTitle: '14-inch Graphite Laptop in Ballistic Nylon Sleeve',
    foundTitle: 'Dark Aluminum Ultrabook with Charcoal Zip Case',
    image: '/src/assets/images/showcase_laptop_sleeve_1796905493616.jpg',
    category: 'Electronics',
    city: 'Chicago',
    timeDelta: '1 day apart',
    score: 79,
    confidence: 'Strong match',
    extractedAttributes: ['Graphite aluminum chassis', 'Dual USB-C ports', 'Charcoal ballistic nylon weave'],
    explanation:
      'Visual extraction confirmed dual left-side USB-C geometry and textured charcoal nylon sleeve; private serial number check queued for verification.',
  },
  {
    id: 'watch',
    label: 'Steel Dive Watch',
    lostTitle: 'Brushed Steel Automatic Watch (Navy Nylon Strap)',
    foundTitle: 'AEGIS Silver Bezel Watch on Blue Strap',
    image: '/src/assets/images/showcase_watch_luggage_1796905494151.jpg',
    category: 'Watches & Jewelry',
    city: 'Boston',
    timeDelta: '6 hours apart',
    score: 88,
    confidence: 'Strong match',
    extractedAttributes: ['Brushed steel rotating bezel', 'Midnight navy woven strap', 'Date window at 6 o’clock'],
    explanation:
      'Vision Detective extracted dial layout and navy woven NATO-style strap, aligning within 6 hours of the terminal departure timestamp.',
  },
];

export default function LandingPage() {
  const [activeScenarioIdx, setActiveScenarioIdx] = useState(0);
  const [stats, setStats] = useState<{
    totalReports: number;
    lostReports: number;
    foundReports: number;
    recoveredItems: number;
    activeCities: number;
  } | null>(null);
  const [statsError, setStatsError] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicStats()
      .then((data) => {
        if (active) setStats(data);
      })
      .catch(() => {
        if (active) setStatsError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeScenario = ARCHITECTURE_SCENARIOS[activeScenarioIdx];

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100">
      <PublicNavbar />

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-cyan-400 tracking-wide mb-4">
              TRACE · The Intelligent Lost &amp; Found Network
            </p>
            <h1
              className="font-display font-bold text-white tracking-tight leading-[1.08] mb-6"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', textWrap: 'balance' }}
            >
              Lost something? Let intelligence find it.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl mb-8">
              TRACE connects people who lose belongings with people who find them using multimodal
              image recognition, semantic matching, privacy-preserving ownership verification, and
              guided public recovery.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/report/lost">
                <Button size="lg">
                  Report Lost Item
                  <ArrowRight className="w-4 h-4 ml-2" aria-hidden="true" />
                </Button>
              </Link>
              <Link to="/report/found">
                <Button variant="secondary" size="lg">
                  Report Found Item
                </Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 flex">
            <div className="relative w-full rounded-2xl overflow-hidden border border-slate-800/90 bg-[#0B1020] min-h-[300px] lg:h-full">
              <ItemImage
                src="/src/assets/images/hero_trace_network_1796905493017.jpg"
                alt="Transit concourse bench showing a charcoal leather bag and brushed titanium wristwatch awaiting recovery"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#060913]/90 via-[#060913]/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-6">
                <p className="text-sm font-medium text-white">
                  Multimodal attribute extraction &amp; verified handoff
                </p>
                <p className="text-xs text-slate-300 mt-1">
                  Private serial numbers and hidden clues stay isolated until ownership is verified.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Real Database Statistics Strip */}
        <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-slate-800/80 py-8">
          <div>
            <p className="text-xs text-slate-400">Active &amp; Historical Reports</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {stats ? stats.totalReports : statsError ? '—' : '…'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Lost Item Reports</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {stats ? stats.lostReports : statsError ? '—' : '…'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Found Item Reports</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
              {stats ? stats.foundReports : statsError ? '—' : '…'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-400">Verified Recoveries · Cities</p>
            <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-cyan-300 tabular-nums">
              {stats ? `${stats.recoveredItems} / ${stats.activeCities}` : statsError ? '—' : '…'}
            </p>
          </div>
        </div>
      </section>

      {/* Interactive AI Matching Walkthrough */}
      <section id="ai-matching" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div>
            <p className="text-xs font-medium text-violet-400 mb-2">
              Interactive Architecture Walkthrough
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Explainable four-agent matching pipeline
            </h2>
          </div>
          <div className="flex flex-wrap gap-2 bg-[#0B1020] p-1 rounded-lg border border-slate-800">
            {ARCHITECTURE_SCENARIOS.map((sc, idx) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setActiveScenarioIdx(idx)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  idx === activeScenarioIdx
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeScenario.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 bg-[#0B1020] border border-slate-800/90 rounded-2xl p-6 sm:p-8"
          >
            <div className="lg:col-span-5">
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-800">
                <ItemImage
                  src={activeScenario.image}
                  alt={activeScenario.foundTitle}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>{activeScenario.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeScenario.city}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeScenario.timeDelta}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Lost Report</p>
                    <p className="text-sm font-semibold text-white">{activeScenario.lostTitle}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Found Candidate</p>
                    <p className="text-sm font-semibold text-cyan-300">
                      {activeScenario.foundTitle}
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <p className="text-xs text-slate-400 mb-2">
                    Vision Detective Extracted Signals
                  </p>
                  <p className="text-sm text-slate-200">
                    {activeScenario.extractedAttributes.join(' · ')}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <p className="text-xs text-slate-400 mb-2">
                    Match Intelligence Reasoning
                  </p>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {activeScenario.explanation}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-slate-800/80">
                <div>
                  <p className="text-xs text-slate-400">Weighted Compatibility Score (Sample)</p>
                  <p className="font-display text-2xl font-bold text-white tabular-nums">
                    {activeScenario.score} / 100 ·{' '}
                    <span className="text-cyan-300 text-base font-semibold">
                      {activeScenario.confidence}
                    </span>
                  </p>
                </div>
                <Link to="/explore">
                  <Button variant="secondary" size="sm">
                    Browse Live Directory
                  </Button>
                </Link>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* How TRACE Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-cyan-400 mb-2">Workflow Architecture</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            From report intake to verified handoff
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="bg-[#0B1020] border border-slate-800/80 rounded-xl p-6 space-y-3">
            <p className="text-xs font-mono text-violet-400">01. Vision Detective</p>
            <h3 className="text-base font-semibold text-white">Structured Intake</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Upload a photo and our vision agent identifies category, materials, dominant colors,
              and visible features while keeping private clues isolated.
            </p>
          </div>
          <div className="bg-[#0B1020] border border-slate-800/80 rounded-xl p-6 space-y-3">
            <p className="text-xs font-mono text-violet-400">02. Match Intelligence</p>
            <h3 className="text-base font-semibold text-white">Hybrid Filtering</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Deterministic category, city, and timestamp rules prune mismatches before Gemini ranks
              visual and semantic similarity with clear explanations.
            </p>
          </div>
          <div className="bg-[#0B1020] border border-slate-800/80 rounded-xl p-6 space-y-3">
            <p className="text-xs font-mono text-violet-400">03. Ownership Verification</p>
            <h3 className="text-base font-semibold text-white">Evidence Review</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Claimants submit private identifying proof. The Verification Agent organizes evidence
              gaps while leaving final confirmation strictly to humans.
            </p>
          </div>
          <div className="bg-[#0B1020] border border-slate-800/80 rounded-xl p-6 space-y-3">
            <p className="text-xs font-mono text-violet-400">04. Recovery Coordinator</p>
            <h3 className="text-base font-semibold text-white">Safe Public Exchange</h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Guides both parties toward staffed public exchange desks and daytime windows without
              exposing personal phone numbers or home addresses.
            </p>
          </div>
        </div>
      </section>

      {/* Trust & Safety Section */}
      <section id="trust-safety" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-[#0B1020] border border-slate-800/90 rounded-2xl p-8 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-medium text-cyan-400">Trust, Privacy &amp; Security</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Built to protect ownership secrets and personal safety
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Public lost-and-found boards often fail because exposing serial numbers invites false
              claims. TRACE isolates private clues in owner-only database records and enforces
              human-verified evidence review before recovery begins.
            </p>
          </div>

          <div className="lg:col-span-5 space-y-4 text-sm text-slate-300">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Private serial numbers and hidden marks are never shown in public search.</span>
            </div>
            <div className="flex items-start gap-3">
              <Eye className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>AI recommends and explains matches, but never declares legal ownership alone.</span>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Guided public meeting checklists keep home addresses and phone numbers off-platform.</span>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>Verified Firebase identity tokens protect every mutation and notification.</span>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-sm text-slate-400">
          <div>
            <p className="font-display font-bold text-white">TRACE</p>
            <p className="text-xs text-slate-500 mt-1">
              The Intelligent Lost &amp; Found Network · Privacy-first AI recovery
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <Link to="/explore" className="hover:text-white transition-colors">
              Explore Reports
            </Link>
            <Link to="/report/lost" className="hover:text-white transition-colors">
              Report Lost
            </Link>
            <Link to="/report/found" className="hover:text-white transition-colors">
              Report Found
            </Link>
            <Link to="/auth" className="hover:text-white transition-colors">
              Sign In
            </Link>
            <a href="mailto:support@trace-network.app" className="hover:text-white transition-colors">
              support@trace-network.app
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
