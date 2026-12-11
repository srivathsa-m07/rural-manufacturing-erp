import {
  BrandMark,
  IconArrowRight,
  IconArtisans,
  IconBom,
  IconCheck,
  IconMapPin,
  IconOrders,
  IconProcurement,
  IconProduction,
  IconQuality,
  IconShield,
  IconSparkles,
} from '../components/ui/Icons.tsx';

const CRAFT_HUBS = [
  {
    code: 'HUB-01 · MATHALAMPAARAI',
    name: 'Coconut Shell Craft Studio',
    specialty:
      'Artisanal bowls, serving spoons, desk organizers & eco-giftware carved from seasoned shells.',
    metricLeft: 'Tenkasi District',
    metricRight: 'Zero-Waste Turning',
  },
  {
    code: 'HUB-02 · SURANDAI',
    name: 'Terracotta & Natural Clay Guild',
    specialty:
      'Hand-molded botanical pendants, earrings & festive decor kiln-fired by women master potters.',
    metricLeft: 'Kiln & Pigments',
    metricRight: 'Batch QC Inspected',
  },
  {
    code: 'HUB-03 · SANKARANKOVIL',
    name: 'Banana Fiber Weaving Unit',
    specialty:
      'Braided mats, storage baskets & woven homeware crafted from agricultural pseudo-stem fiber.',
    metricLeft: 'Upcycled Ag-Fiber',
    metricRight: 'Piece-Rate Logged',
  },
  {
    code: 'HUB-04 · TAMIL NADU NETWORK',
    name: 'Palm Leaf & Heritage Foods',
    specialty:
      'Woven palm-leaf containers and traceable rural mixes packed under strict batch provenance.',
    metricLeft: 'Cluster Isolated',
    metricRight: 'Full Audit Trail',
  },
] as const;

const PLATFORM_PILLARS = [
  {
    icon: <IconOrders size={20} />,
    title: 'Orders, Customers & Dispatch Slips',
    desc: 'Capture B2B & institutional craft orders, step approvals cleanly through workflow gates, generate printable invoices, and track customer deliveries.',
  },
  {
    icon: <IconProcurement size={20} />,
    title: 'Supplier POs, GRN & Multi-Hub Stock',
    desc: 'Raise purchase orders directly from low-stock reorder alerts, record Goods Receipt Notes into exact warehouses, and prevent stockouts.',
  },
  {
    icon: <IconBom size={20} />,
    title: 'Multi-Stage BOM & Shortage Simulator',
    desc: 'Model raw material recipes, inspect unit product cost breakdown & margin visibility, and simulate component shortages before scheduling batches.',
  },
  {
    icon: <IconProduction size={20} />,
    title: 'Production Plans, Batches & Work Logs',
    desc: 'Convert demand into scheduled cluster batches, issue exact BOM components to workshops, and record individual artisan completion quantities.',
  },
  {
    icon: <IconQuality size={20} />,
    title: 'Quality Inspections & CAPA Closure',
    desc: 'Enforce pass/fail/rework quality gates on every finished batch, log root causes, and track corrective actions until resolution.',
  },
  {
    icon: <IconArtisans size={20} />,
    title: 'Artisan Attendance & Payout Settlement',
    desc: 'Calculate fair piece-rate earnings directly from verified work logs, approve wages with one click, and settle disbursements with printable payslips.',
  },
] as const;

export function LandingPage({ onNavigateLogin }: { onNavigateLogin: () => void }) {
  return (
    <div className="lp-shell">
      <header className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <a href="#top" className="lp-brand">
            <BrandMark size={34} />
            <div>
              <span style={{ display: 'block', lineHeight: 1.05 }}>Kottravai</span>
              <span
                style={{
                  display: 'block',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  color: 'var(--muted)',
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                }}
              >
                Craft Enterprise OS
              </span>
            </div>
          </a>

          <nav className="lp-nav-links" aria-label="Landing Navigation">
            <a href="#craft-hubs">Craft Hubs</a>
            <a href="#platform">ERP Modules</a>
            <a href="#copilot">Kottravai AI</a>
            <a href="#governance">Security &amp; RBAC</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onNavigateLogin}>
              Sign In
            </button>
            <button type="button" className="btn" onClick={onNavigateLogin}>
              Open Workspace <IconArrowRight size={15} />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="lp-hero">
          <div className="lp-container lp-hero-grid">
            <div>
              <span className="lp-eyebrow">
                <IconSparkles size={13} /> Tamil Nadu Women-Led Craft Collective ERP
              </span>
              <h1>Empowering Rural Craft Hubs With Enterprise Precision.</h1>
              <p className="lp-hero-lead">
                From transitioning rural women out of informal labor into dignified craft careers,
                Kottravai runs every Mathalampaarai coconut workshop, Surandai terracotta kiln, and
                Sankarankovil weaving unit on one unified operating system.
              </p>

              <div className="lp-hero-cta">
                <button type="button" className="btn btn-lg" onClick={onNavigateLogin}>
                  Enter Executive Workspace <IconArrowRight size={16} />
                </button>
                <a href="#platform" className="btn btn-secondary btn-lg">
                  Explore Platform Capabilities
                </a>
              </div>

              <div className="lp-trust-line">
                <span>
                  <IconCheck size={15} color="var(--emerald)" /> Fail-Closed Cluster Isolation
                </span>
                <span>
                  <IconCheck size={15} color="var(--emerald)" /> Verified Piece-Rate Payroll
                </span>
                <span>
                  <IconCheck size={15} color="var(--emerald)" /> Read-Only Gemini AI Copilot
                </span>
              </div>
            </div>

            <div className="lp-hero-preview" aria-label="Kottravai Operations Overview">
              <div className="lp-preview-top">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <IconShield size={14} color="#E0A443" /> KOTTRAVAI COMMAND CONSOLE
                </span>
                <span>POSTGRESQL · RBAC ACTIVE</span>
              </div>

              <div className="lp-preview-kpis">
                <div className="lp-preview-tile">
                  <span>Order-to-Cash Flow</span>
                  <strong>Orders + Dispatch</strong>
                  <small>GST &amp; buyer invoice trace</small>
                </div>
                <div className="lp-preview-tile">
                  <span>Inventory Governance</span>
                  <strong>Multi-Hub Stock</strong>
                  <small>Reorder threshold alerts</small>
                </div>
                <div className="lp-preview-tile">
                  <span>Shop-Floor BOM</span>
                  <strong>Batch Costing</strong>
                  <small>Real-time material shortage check</small>
                </div>
                <div className="lp-preview-tile">
                  <span>Artisan Welfare</span>
                  <strong>Piece-Rate Ledger</strong>
                  <small>Attendance-linked payouts</small>
                </div>
              </div>

              <div className="lp-preview-ai-box">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontWeight: 700,
                    marginBottom: '0.35rem',
                    color: '#F6D186',
                  }}
                >
                  <IconSparkles size={15} /> Kottravai AI Copilot (Read-Only · 16 ERP Tools)
                </div>
                &ldquo;Ask about pending B2B dispatches, raw materials below reorder level, cluster
                QC pass rates, or unpaid artisan earnings — every figure comes strictly from
                verified PostgreSQL rows.&rdquo;
              </div>
            </div>
          </div>
        </section>

        <section className="lp-stats-band" aria-label="Operational Foundations">
          <div className="lp-container lp-stats-grid">
            <div className="lp-stat-item">
              <strong>4+ Craft Hubs</strong>
              <span>Specialized cluster isolation across Tenkasi &amp; southern Tamil Nadu</span>
            </div>
            <div className="lp-stat-item">
              <strong>100% Traceable</strong>
              <span>BOM-to-batch-to-QC genealogy with document attachments &amp; CAPA logs</span>
            </div>
            <div className="lp-stat-item">
              <strong>16 Live AI Tools</strong>
              <span>LangGraph.js &amp; Gemini copilot grounded cleanly in authorized ERP data</span>
            </div>
            <div className="lp-stat-item">
              <strong>Zero-Trust RBAC</strong>
              <span>Per-cluster permission scoping enforced on every backend route</span>
            </div>
          </div>
        </section>

        <section id="craft-hubs" className="lp-section">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-eyebrow">
                <IconMapPin size={13} /> Authentic Grounded Operations
              </span>
              <h2>Built Around Tamil Nadu&rsquo;s Rural Craft Ecosystem</h2>
              <p>
                Generic enterprise suites fail decentralized village workshops. Kottravai models
                each craft hub&rsquo;s unique raw materials, artisan piece rates, and cluster
                inventory directly in code.
              </p>
            </div>

            <div className="lp-clusters-grid">
              {CRAFT_HUBS.map((hub) => (
                <article key={hub.code} className="lp-cluster-card">
                  <span className="lp-cluster-tag">{hub.code}</span>
                  <h3>{hub.name}</h3>
                  <p>{hub.specialty}</p>
                  <div className="lp-cluster-meta">
                    <span>{hub.metricLeft}</span>
                    <span>{hub.metricRight}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="platform" className="lp-section lp-section-alt">
          <div className="lp-container">
            <div className="lp-section-head">
              <span className="lp-eyebrow">
                <IconBom size={13} /> End-to-End ERP Architecture
              </span>
              <h2>Six Tightly Integrated Manufacturing Pillars</h2>
              <p>
                Zero spreadsheets between customer order entry, warehouse stock replenishment, batch
                production, quality assurance, and artisan payouts.
              </p>
            </div>

            <div className="lp-modules-grid">
              {PLATFORM_PILLARS.map((item) => (
                <article key={item.title} className="lp-feature-card">
                  <div className="lp-feature-icon">{item.icon}</div>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="copilot" className="lp-section">
          <div className="lp-container">
            <div className="lp-cta-banner">
              <div>
                <span
                  className="lp-eyebrow"
                  style={{
                    background: 'rgba(255,255,255,0.12)',
                    borderColor: 'rgba(255,255,255,0.2)',
                    color: '#F6D186',
                  }}
                >
                  <IconSparkles size={13} /> Kottravai AI Copilot
                </span>
                <h2 style={{ marginTop: '0.85rem' }}>
                  Operational Answers With Source Provenance — Zero Hallucination.
                </h2>
                <p>
                  Orchestrated with LangGraph.js and Gemini across 16 read-only domain tools. Every
                  response enforces cluster isolation, cites database sources, and timestamps
                  retrieval.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-lg" onClick={onNavigateLogin}>
                  Sign In to Ask Kottravai AI <IconArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </section>

        <section id="governance" className="lp-section" style={{ paddingTop: 0 }}>
          <div className="lp-container">
            <div className="lp-modules-grid">
              <div className="panel" style={{ marginBottom: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  <IconShield size={18} color="var(--brand)" />
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>
                    Cluster Isolation &amp; JWT Security
                  </h3>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                  Cluster coordinators only see orders, warehouses, QC logs, and artisans within
                  their assigned geography. Central management retains full oversight.
                </p>
              </div>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  <IconQuality size={18} color="var(--emerald)" />
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>Immutable Mutation Audit Logs</h3>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                  Every status approval, warehouse adjustment, quality inspection, and artisan
                  payment batch writes an actor-attributed trail in PostgreSQL.
                </p>
              </div>
              <div className="panel" style={{ marginBottom: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  <IconProduction size={18} color="var(--teal)" />
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>Instant CSV &amp; Print Readiness</h3>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
                  Export stock registers, buyer order schedules, QC audits, and wage summaries to
                  CSV or print standardized buyer dispatch &amp; artisan payment slips.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-grid">
            <div>
              <div className="lp-brand" style={{ color: '#ffffff', marginBottom: '0.85rem' }}>
                <BrandMark size={30} />
                <span>Kottravai Enterprise ERP</span>
              </div>
              <p style={{ margin: 0, fontSize: '0.86rem', color: '#a89c92', maxWidth: '38ch' }}>
                Rural manufacturing operating system powering women-led sustainable craft
                enterprises across Tamil Nadu with transparency, quality discipline, and fair
                piece-rate compensation.
              </p>
            </div>

            <div>
              <h4>Modules</h4>
              <ul>
                <li>
                  <a href="#platform">Orders &amp; Dispatch</a>
                </li>
                <li>
                  <a href="#platform">Procurement &amp; Stock</a>
                </li>
                <li>
                  <a href="#platform">Production &amp; BOM</a>
                </li>
                <li>
                  <a href="#platform">QC &amp; Artisan Payroll</a>
                </li>
              </ul>
            </div>

            <div>
              <h4>Craft Clusters</h4>
              <ul>
                <li>
                  <a href="#craft-hubs">Mathalampaarai (CS-01)</a>
                </li>
                <li>
                  <a href="#craft-hubs">Surandai (TC-02)</a>
                </li>
                <li>
                  <a href="#craft-hubs">Sankarankovil (BF-03)</a>
                </li>
                <li>
                  <a href="#craft-hubs">Tenkasi Hub (PL-04)</a>
                </li>
              </ul>
            </div>

            <div>
              <h4>Workspace</h4>
              <ul>
                <li>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{
                      padding: 0,
                      color: '#e5ddd4',
                      fontWeight: 600,
                      fontSize: '0.86rem',
                    }}
                    onClick={onNavigateLogin}
                  >
                    Staff Sign In
                  </button>
                </li>
                <li>
                  <a href="#copilot">Kottravai AI Copilot</a>
                </li>
                <li>
                  <a href="#governance">Security &amp; Audit Trail</a>
                </li>
              </ul>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <span>
              &copy; {new Date().getFullYear()} Kottravai Rural Manufacturing Collective. Built for
              enterprise craft operations.
            </span>
            <span>Read-Only AI Guardrails · Cluster-Scoped RBAC · PostgreSQL + Prisma</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
