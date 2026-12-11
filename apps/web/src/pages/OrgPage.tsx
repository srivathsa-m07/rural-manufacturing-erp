import { type SyntheticEvent, useCallback, useEffect, useState } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { downloadCsv, suggestDocCode } from '../components/ui/csvExport.ts';
import { DataTable, type Column } from '../components/ui/DataTable.tsx';
import { Drawer } from '../components/ui/Drawer.tsx';
import {
  IconDownload,
  IconOrg,
  IconPlus,
  IconSearch,
  IconShield,
} from '../components/ui/Icons.tsx';
import { KpiCard } from '../components/ui/KpiCard.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface Cluster {
  id: string;
  code: string;
  name: string;
  region: string | null;
}

interface Role {
  id: string;
  code: string;
  name: string;
}

interface UserRow {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  role: { code: string; name: string };
  cluster?: { code: string; name: string } | null;
}

interface AuditLogRow {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  occurredAt: string;
  actor?: { fullName: string; email: string } | null;
}

type OrgTab = 'clusters' | 'users' | 'audit';
type OrgDrawer = 'new-cluster' | 'new-user' | null;

export function OrgPage() {
  const { hasPermission } = useAuth();
  const canManageUsers = hasPermission('users:manage');
  const canReadAudit = hasPermission('audit:read');

  const [tab, setTab] = useState<OrgTab>('clusters');
  const [drawer, setDrawer] = useState<OrgDrawer>(null);

  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');

  // New Cluster form
  const [clCode, setClCode] = useState(() => suggestDocCode('CL'));
  const [clName, setClName] = useState('');
  const [clRegion, setClRegion] = useState('Tenkasi District, Tamil Nadu');

  // New User form
  const [uEmail, setUEmail] = useState('');
  const [uName, setUName] = useState('');
  const [uPassword, setUPassword] = useState('');
  const [uRoleId, setURoleId] = useState('');
  const [uClusterId, setUClusterId] = useState('');

  const fetchAll = useCallback(async () => {
    const [cRes, rRes, uRes, aRes] = await Promise.all([
      apiRequest<Cluster[]>('/api/v1/org/clusters'),
      canManageUsers
        ? apiRequest<Role[]>('/api/v1/org/roles')
        : Promise.resolve({ data: [] as Role[] }),
      canManageUsers
        ? apiRequest<UserRow[]>('/api/v1/org/users')
        : Promise.resolve({ data: [] as UserRow[] }),
      canReadAudit
        ? apiRequest<AuditLogRow[]>('/api/v1/org/audit-logs?pageSize=100')
        : Promise.resolve({ data: [] as AuditLogRow[] }),
    ]);

    return {
      clusters: cRes.data,
      roles: rRes.data,
      users: uRes.data,
      auditLogs: aRes.data,
    };
  }, [canManageUsers, canReadAudit]);

  const applyBundle = useCallback(
    (bundle: {
      clusters: Cluster[];
      roles: Role[];
      users: UserRow[];
      auditLogs: AuditLogRow[];
    }) => {
      setClusters(bundle.clusters);
      setRoles(bundle.roles);
      setUsers(bundle.users);
      setAuditLogs(bundle.auditLogs);
      setURoleId((prev) => prev || bundle.roles[0]?.id || '');
    },
    [],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      applyBundle(await fetchAll());
      setError(null);
    } catch (err: unknown) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to load organization governance.',
      );
    } finally {
      setLoading(false);
    }
  }, [applyBundle, fetchAll]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const bundle = await fetchAll();
        if (!cancelled) {
          applyBundle(bundle);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : 'Failed to load organization governance.',
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [applyBundle, fetchAll]);

  async function handleCreateCluster(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/org/clusters', {
        method: 'POST',
        body: JSON.stringify({
          code: clCode,
          name: clName,
          region: clRegion || undefined,
        }),
      });
      setClCode(suggestDocCode('CL'));
      setClName('');
      setDrawer(null);
      setFeedback('Craft manufacturing cluster added.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create cluster.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateUser(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/api/v1/org/users', {
        method: 'POST',
        body: JSON.stringify({
          email: uEmail,
          fullName: uName,
          password: uPassword,
          roleId: uRoleId,
          clusterId: uClusterId || undefined,
        }),
      });
      setUEmail('');
      setUName('');
      setUPassword('');
      setDrawer(null);
      setFeedback('RBAC staff account provisioned.');
      await reload();
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to provision user.');
    } finally {
      setSubmitting(false);
    }
  }

  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredAudit = auditLogs.filter(
    (log) =>
      !normalizedSearch ||
      log.entityType.toLowerCase().includes(normalizedSearch) ||
      log.action.toLowerCase().includes(normalizedSearch) ||
      (log.actor?.fullName ?? '').toLowerCase().includes(normalizedSearch),
  );

  const clusterColumns: Column<Cluster>[] = [
    { key: 'code', header: 'Hub Code', render: (c) => <strong className="mono">{c.code}</strong> },
    { key: 'name', header: 'Manufacturing Hub', render: (c) => <strong>{c.name}</strong> },
    { key: 'region', header: 'District / Region', render: (c) => c.region ?? 'Tamil Nadu' },
  ];

  const userColumns: Column<UserRow>[] = [
    {
      key: 'name',
      header: 'Staff Member',
      render: (u) => (
        <div>
          <span className="cell-title">{u.fullName}</span>
          <span className="cell-sub">{u.email}</span>
        </div>
      ),
    },
    { key: 'role', header: 'RBAC Role', render: (u) => <StatusBadge status={u.role.code} /> },
    {
      key: 'scope',
      header: 'Cluster Isolation Scope',
      render: (u) =>
        u.cluster ? `${u.cluster.name} (${u.cluster.code})` : 'All Clusters (Central)',
    },
    {
      key: 'st',
      header: 'Status',
      render: (u) => <StatusBadge status={u.isActive ? 'ACTIVE' : 'INACTIVE'} />,
    },
  ];

  const auditColumns: Column<AuditLogRow>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      render: (l) => <span className="mono">{new Date(l.occurredAt).toLocaleString()}</span>,
    },
    {
      key: 'actor',
      header: 'Authorized Actor',
      render: (l) => l.actor?.fullName ?? 'System Process',
    },
    { key: 'act', header: 'Action', render: (l) => <StatusBadge status={l.action} /> },
    {
      key: 'entity',
      header: 'Target Entity',
      render: (l) => (
        <div>
          <span className="cell-title">{l.entityType}</span>
          <span className="cell-sub mono">{l.entityId}</span>
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <span className="page-eyebrow">
            <IconOrg size={12} /> Governance, Security &amp; Clusters
          </span>
          <h1>Clusters, Staff RBAC &amp; Audit Trail</h1>
          <p className="page-subtitle">
            Manage geographical craft hubs, least-privilege staff accounts, and immutable compliance
            audit logs.
          </p>
        </div>

        <div className="page-actions">
          {canReadAudit && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                downloadCsv(
                  'kottravai-audit-trail.csv',
                  ['Timestamp', 'Actor', 'Action', 'Entity Type', 'Entity ID'],
                  filteredAudit.map((l) => [
                    l.occurredAt,
                    l.actor?.fullName ?? 'System',
                    l.action,
                    l.entityType,
                    l.entityId,
                  ]),
                );
              }}
            >
              <IconDownload size={15} /> Audit CSV
            </button>
          )}
          {canManageUsers && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrawer('new-cluster');
                }}
              >
                <IconPlus size={15} /> New Hub
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDrawer('new-user');
                }}
              >
                <IconPlus size={15} /> Provision Staff
              </button>
            </>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={feedback} />

      <div className="kpi-grid">
        <KpiCard
          label="Craft Manufacturing Hubs"
          tone="brand"
          icon={<IconOrg size={16} />}
          value={clusters.length}
          sub="Cluster isolation active"
        />
        <KpiCard
          label="Authorized ERP Staff"
          icon={<IconShield size={16} />}
          value={users.length}
          sub={`${String(roles.length)} configured RBAC roles`}
        />
        <KpiCard
          label="Audit Log Entries"
          value={auditLogs.length}
          sub="Actor-attributed PostgreSQL trail"
        />
      </div>

      <div className="pill-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'clusters'}
          className={`pill-tab ${tab === 'clusters' ? 'active' : ''}`}
          onClick={() => {
            setTab('clusters');
          }}
        >
          Manufacturing Hubs <span className="pill-count">{clusters.length}</span>
        </button>
        {canManageUsers && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'users'}
            className={`pill-tab ${tab === 'users' ? 'active' : ''}`}
            onClick={() => {
              setTab('users');
            }}
          >
            Staff &amp; RBAC <span className="pill-count">{users.length}</span>
          </button>
        )}
        {canReadAudit && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'audit'}
            className={`pill-tab ${tab === 'audit' ? 'active' : ''}`}
            onClick={() => {
              setTab('audit');
            }}
          >
            Audit Compliance Trail <span className="pill-count">{auditLogs.length}</span>
          </button>
        )}
      </div>

      <section className="panel">
        <div className="filter-toolbar">
          <div className="filter-toolbar-left">
            <div className="input-icon-wrap">
              <IconSearch size={15} />
              <input
                type="search"
                aria-label="Filter governance records"
                placeholder="Search entity, action, actor, or hub..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                }}
              />
            </div>
          </div>
        </div>

        {tab === 'clusters' && (
          <DataTable
            columns={clusterColumns}
            rows={clusters}
            rowKey={(c) => c.id}
            loading={loading}
            error={null}
            emptyMessage="No clusters registered."
          />
        )}
        {tab === 'users' && canManageUsers && (
          <DataTable
            columns={userColumns}
            rows={users}
            rowKey={(u) => u.id}
            loading={loading}
            error={null}
            emptyMessage="No staff accounts found."
          />
        )}
        {tab === 'audit' && canReadAudit && (
          <DataTable
            columns={auditColumns}
            rows={filteredAudit}
            rowKey={(l) => l.id}
            loading={loading}
            error={null}
            emptyMessage="No audit trail events recorded yet."
          />
        )}
      </section>

      <Drawer
        open={drawer === 'new-cluster'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Register Craft Manufacturing Hub"
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawer(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="cl-form" className="btn" disabled={submitting}>
              {submitting ? 'Saving...' : 'Create Hub'}
            </button>
          </>
        }
      >
        <form
          id="cl-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateCluster(e);
          }}
        >
          <div>
            <label htmlFor="cl-code">Cluster Code</label>
            <input
              id="cl-code"
              className="mono"
              required
              value={clCode}
              onChange={(e) => {
                setClCode(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="cl-name">Hub Name</label>
            <input
              id="cl-name"
              required
              value={clName}
              onChange={(e) => {
                setClName(e.target.value);
              }}
              placeholder="e.g., Pavoorchatram Palm Craft Unit"
            />
          </div>
          <div>
            <label htmlFor="cl-reg">District / Region</label>
            <input
              id="cl-reg"
              value={clRegion}
              onChange={(e) => {
                setClRegion(e.target.value);
              }}
            />
          </div>
        </form>
      </Drawer>

      <Drawer
        open={drawer === 'new-user'}
        onClose={() => {
          setDrawer(null);
        }}
        title="Provision ERP Staff User"
        subtitle="Assign role-based permissions and cluster boundary."
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setDrawer(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" form="usr-form" className="btn" disabled={submitting}>
              {submitting ? 'Provisioning...' : 'Provision User'}
            </button>
          </>
        }
      >
        <form
          id="usr-form"
          className="form-stack"
          onSubmit={(e) => {
            void handleCreateUser(e);
          }}
        >
          <div>
            <label htmlFor="u-name">Full Name</label>
            <input
              id="u-name"
              required
              value={uName}
              onChange={(e) => {
                setUName(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="u-email">Work Email</label>
            <input
              id="u-email"
              type="email"
              required
              value={uEmail}
              onChange={(e) => {
                setUEmail(e.target.value);
              }}
            />
          </div>
          <div>
            <label htmlFor="u-pass">Initial Password (min 8 chars)</label>
            <input
              id="u-pass"
              type="password"
              minLength={8}
              required
              value={uPassword}
              onChange={(e) => {
                setUPassword(e.target.value);
              }}
            />
          </div>
          <div className="form-grid">
            <div>
              <label htmlFor="u-role">Role</label>
              <select
                id="u-role"
                required
                value={uRoleId}
                onChange={(e) => {
                  setURoleId(e.target.value);
                }}
              >
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="u-cl">Assigned Cluster Scope</label>
              <select
                id="u-cl"
                value={uClusterId}
                onChange={(e) => {
                  setUClusterId(e.target.value);
                }}
              >
                <option value="">All Clusters (Central)</option>
                {clusters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </Drawer>
    </div>
  );
}
