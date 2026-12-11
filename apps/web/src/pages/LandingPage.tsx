export function LandingPage({ onOpenSignIn }: { onOpenSignIn: () => void }) {
  return (
    <div className="landing-page">
      <header className="landing-header">
        <div className="landing-nav-inner">
          <div className="brand-mark">
            <div className="brand-emblem" aria-hidden="true">
              K
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '1rem' }}>Kottravai ERP</strong>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Rural Manufacturing Operating System
              </span>
            </div>
          </div>

          <nav className="landing-links" aria-label="Public Navigation">
            <a href="#capabilities">Capabilities</a>
            <a href="#clusters">Craft Clusters</a>
            <a href="#copilot">Kottravai AI</a>
            <a href="#security">Security</a>
            <button type="button" className="btn" onClick={onOpenSignIn}>
              Sign In to Console
            </button>
          </nav>
        </div>
      </header>

      <main>
        <section className="landing-hero">
          <div>
            <span className="hero-eyebrow">
              Enterprise Resource Planning • Distributed Craft Clusters
            </span>
            <h1 className="hero-title">
              From Rural Artisan Looms to Global Retail Delivery — In One Platform.
            </h1>
            <p className="hero-subtitle">
              Kottravai ERP unifies sales order fulfillment, Bill of Materials planning, warehouse
              stock ledgers, cluster production batches, quality inspections, fair-rate artisan
              payroll, and read-only AI operational intelligence.
            </p>
            <div className="hero-cta-row">
              <button type="button" className="btn" onClick={onOpenSignIn}>
                Launch ERP Workspace
              </button>
              <a href="#capabilities" className="btn btn-secondary">
                Explore Platform Modules
              </a>
            </div>
            <div className="hero-stats">
              <div>
                <strong>8 Modules</strong>
                <span>Orders to Artisan Payroll</span>
              </div>
              <div>
                <strong>16 AI Tools</strong>
                <span>Read-Only Grounded Copilot</span>
              </div>
              <div>
                <strong>7 RBAC Roles</strong>
                <span>Cluster-Isolated Data Scope</span>
              </div>
            </div>
          </div>

          <div className="hero-preview-card" aria-label="Platform capabilities overview">
            <div className="card-header-row">
              <strong>Operational Command Center</strong>
              <span className="badge success">Live PostgreSQL + AI</span>
            </div>
            <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Built for founders, cluster coordinators, quality inspectors, and finance teams to
              coordinate distributed rural manufacturing without spreadsheets.
            </p>
            <div className="hero-preview-grid">
              <div className="hero-mini-tile">
                <small>Order Fulfillment</small>
                <strong>Quotes → Dispatches</strong>
              </div>
              <div className="hero-mini-tile">
                <small>BOM & Procurement</small>
                <strong>Shortage Auto-Calc</strong>
              </div>
              <div className="hero-mini-tile">
                <small>Shop-Floor Quality</small>
                <strong>Yield & Rework Logs</strong>
              </div>
              <div className="hero-mini-tile">
                <small>Artisan Compensation</small>
                <strong>Work Logs → Payouts</strong>
              </div>
            </div>
          </div>
        </section>

        <section id="capabilities" className="landing-section">
          <div className="section-heading">
            <h2>Complete Enterprise Operations</h2>
            <p>Every operational workflow connected on a single auditable transaction ledger.</p>
          </div>
          <div className="capability-grid">
            <article className="capability-card">
              <h3>1. Sales Orders & Dispatches</h3>
              <p>
                Multi-line B2B orders with customer tracking, due-date risk alerts, controlled
                status transitions, carrier tracking numbers, POD delivery closure, and print slips.
              </p>
            </article>
            <article className="capability-card">
              <h3>2. Procurement & Authoritative Inventory</h3>
              <p>
                Multi-warehouse stock derived strictly from receipt, issue, transfer, and adjustment
                movements — preventing negative stock and flagging reorder shortfalls in real time.
              </p>
            </article>
            <article className="capability-card">
              <h3>3. Production Plans, Batches & Work Logs</h3>
              <p>
                Cluster-scoped production scheduling linking sales demand to artisan batches, raw
                material issues, daily work logs, and real-time completion percentages.
              </p>
            </article>
            <article className="capability-card">
              <h3>4. Dynamic BOM & Cost Rollups</h3>
              <p>
                Component-level Bill of Materials with wastage allowances, net shortage detection
                against on-hand stock, and per-unit manufacturing margin analysis.
              </p>
            </article>
            <article className="capability-card">
              <h3>5. Quality Inspections & Corrective Actions</h3>
              <p>
                Lot-level pass/rework/fail inspection tracking, batch yield KPIs, rejection rate
                monitoring, and structured corrective action records.
              </p>
            </article>
            <article className="capability-card">
              <h3>6. Attendance, Piece Rates & Artisan Payroll</h3>
              <p>
                Effective-dated work rates, daily cluster attendance, automated gross earnings
                calculations, approval queues, and auditable batch payment settlements.
              </p>
            </article>
          </div>
        </section>

        <section id="clusters" className="landing-section" style={{ paddingTop: 0 }}>
          <div className="section-heading">
            <h2>Multi-Cluster Isolation Built In</h2>
            <p>Each rural production hub operates independently while leadership sees the whole.</p>
          </div>
          <div className="capability-grid">
            <div className="capability-card">
              <span className="badge">CL-MDR</span>
              <h3 style={{ marginTop: '0.5rem' }}>Madurai Weaving Cluster</h3>
              <p>
                Handloom organic cotton stoles, warp/weft batch tracking, and loom stock control.
              </p>
            </div>
            <div className="capability-card">
              <span className="badge">CL-KRR</span>
              <h3 style={{ marginTop: '0.5rem' }}>Karur Textile Cluster</h3>
              <p>Natural botanical indigo dyeing, Khadi finishing, and stitched tote exports.</p>
            </div>
            <div className="capability-card">
              <span className="badge">CL-SLM & CL-TVL</span>
              <h3 style={{ marginTop: '0.5rem' }}>Salem Fiber & Tirunelveli Palm-Leaf</h3>
              <p>Treated banana fiber home storage and palm-leaf craft production clusters.</p>
            </div>
          </div>
        </section>

        <section id="copilot" className="landing-section" style={{ paddingTop: 0 }}>
          <div className="card" style={{ padding: '2rem', background: 'var(--surface-elevated)' }}>
            <div className="page-header" style={{ marginBottom: 0 }}>
              <div>
                <span className="hero-eyebrow" style={{ marginBottom: '0.6rem' }}>
                  Kottravai AI Copilot
                </span>
                <h2>Ask Operational Questions in Natural Language</h2>
                <p style={{ maxWidth: '68ch' }}>
                  Powered by LangGraph.js and Google Gemini with 16 read-only backend ERP tools.
                  Every answer enforces your user permissions and cluster scope, cites database
                  sources with retrieval timestamps, and never fabricates metrics or executes
                  unauthorized writes.
                </p>
              </div>
              <button type="button" className="btn" onClick={onOpenSignIn}>
                Sign In to Try Copilot
              </button>
            </div>
          </div>
        </section>

        <section id="security" className="landing-band">
          <div className="landing-band-inner">
            <div>
              <h3>Fail-Closed Cluster Isolation</h3>
              <p>
                Coordinators only access production, inventory, attendance, and AI insights for
                their assigned artisan cluster. Missing cluster assignments fail closed.
              </p>
            </div>
            <div>
              <h3>Strict RBAC & Audit Trail</h3>
              <p>
                Seven specialized roles enforced on every Express endpoint alongside immutable audit
                logs for orders, stock adjustments, quality decisions, and payouts.
              </p>
            </div>
            <div>
              <h3>Hardened Authentication</h3>
              <p>
                Node crypto `scrypt` password hashing, short-lived `HS256` JWTs with rotating
                refresh token families, and per-IP/user rate limiting.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <div>
            <strong>Kottravai Rural Manufacturing ERP</strong> • Enterprise Resource Planning & AI
            Copilot
          </div>
          <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
            <a href="#capabilities">Capabilities</a>
            <a href="#clusters">Clusters</a>
            <a href="#copilot">AI Copilot</a>
            <a href="#security">Security</a>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSignIn}>
              Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
