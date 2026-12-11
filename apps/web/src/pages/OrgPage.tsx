import { useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { downloadCsv } from '../components/ui/csvExport.ts';

interface Cluster {
  id: string;
  code: string;
  name: string;
  region: string | null;
  isActive: boolean;
}

interface RoleItem {
  id: string;
  code?: string;
  name: string;
  description?: string | null;
}

interface OrgUser {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  role: { code?: string; name: string };
  cluster: { id?: string; code: string; name: string } | null;
}

interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  occurredAt?: string;
  createdAt?: string;
  changes?: Record<string, unknown> | null;
  actor?: { id: string; fullName: string; email: string } | null;
  user?: { id: string; fullName: string; email: string } | null;
}

type OrgTab = 'clusters' | 'users' | 'audit';

export function OrgPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('users:manage');
  const [tab, setTab] = useState<OrgTab>('clusters');
  const [clusters, setClusters] = useState<Cluster[]>([]);
  const [users, setUsers] = useState<OrgUser[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');

  const [userEmail, setUserEmail] = useState('');
  const [userFullName, setUserFullName] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [userRoleId, setUserRoleId] = useState('');
  const [userClusterId, setUserClusterId] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      setLoading(true);
      try {
        const clustersRes = await apiRequest<Cluster[]>('/api/v1/org/clusters');
        if (!cancelled) {
          setClusters(clustersRes.data);
          setError(null);
        }
        if (canManage) {
          const [usersRes, rolesRes, auditRes] = await Promise.all([
            apiRequest<OrgUser[]>('/api/v1/org/users'),
            apiRequest<RoleItem[]>('/api/v1/org/roles'),
            apiRequest<AuditLogItem[]>('/api/v1/org/audit-logs?limit=50'),
          ]);
          if (!cancelled) {
            setUsers(usersRes.data);
            setRoles(rolesRes.data);
            const firstRole = rolesRes.data[0];
            if (firstRole) {
              setUserRoleId((prev) => prev || firstRole.id);
            }
            setAuditLogs(auditRes.data);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : 'Failed to load organization data.',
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
  }, [canManage]);

  async function handleCreateCluster(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<Cluster>('/api/v1/org/clusters', {
        method: 'POST',
        body: JSON.stringify({ code, name, ...(region.trim() ? { region: region.trim() } : {}) }),
      });
      setClusters((prev) => [...prev, res.data]);
      setCode('');
      setName('');
      setRegion('');
      setSuccess('Artisan cluster created.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create cluster.');
    }
  }

  async function handleCreateUser(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiRequest('/api/v1/org/users', {
        method: 'POST',
        body: JSON.stringify({
          email: userEmail.trim(),
          fullName: userFullName.trim(),
          password: userPassword,
          roleId: userRoleId,
          ...(userClusterId ? { clusterId: userClusterId } : {}),
        }),
      });
      const usersRes = await apiRequest<OrgUser[]>('/api/v1/org/users');
      setUsers(usersRes.data);
      setUserEmail('');
      setUserFullName('');
      setUserPassword('');
      setUserClusterId('');
      setSuccess('User created and role permissions assigned.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create user.');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Clusters, Organizational Users & Audit Trail</h1>
          <p>
            Configure distributed Tamil Nadu craft hubs, provision least-privilege user accounts,
            and inspect immutable system activity logs.
          </p>
        </div>
        <div className="page-actions">
          {tab === 'audit' && canManage && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={auditLogs.length === 0}
              onClick={() => {
                downloadCsv(
                  'kottravai-audit-logs.csv',
                  ['Timestamp', 'Action', 'Entity Type', 'Entity ID', 'Actor'],
                  auditLogs.map((a) => [
                    a.occurredAt ?? a.createdAt ?? '',
                    a.action,
                    a.entityType,
                    a.entityId,
                    a.actor?.email ?? a.user?.email ?? 'System',
                  ]),
                );
              }}
            >
              Export Audit CSV
            </button>
          )}
        </div>
      </div>

      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      <div className="tabs">
        <button
          type="button"
          className={tab === 'clusters' ? 'active' : ''}
          onClick={() => {
            setTab('clusters');
          }}
        >
          Clusters ({clusters.length})
        </button>
        {canManage && (
          <>
            <button
              type="button"
              className={tab === 'users' ? 'active' : ''}
              onClick={() => {
                setTab('users');
              }}
            >
              Users & Roles ({users.length})
            </button>
            <button
              type="button"
              className={tab === 'audit' ? 'active' : ''}
              onClick={() => {
                setTab('audit');
              }}
            >
              Audit Logs ({auditLogs.length})
            </button>
          </>
        )}
      </div>

      {tab === 'clusters' && (
        <>
          {canManage && (
            <form
              className="card"
              onSubmit={(e) => {
                void handleCreateCluster(e);
              }}
            >
              <h3 style={{ marginTop: 0 }}>New Artisan Cluster</h3>
              <div className="form-grid">
                <label className="field">
                  Code *
                  <input
                    required
                    placeholder="CL-ERD"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                    }}
                  />
                </label>
                <label className="field">
                  Cluster Name *
                  <input
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                    }}
                  />
                </label>
                <label className="field">
                  Region
                  <input
                    placeholder="District, State"
                    value={region}
                    onChange={(e) => {
                      setRegion(e.target.value);
                    }}
                  />
                </label>
              </div>
              <button type="submit" className="btn">
                Create Cluster
              </button>
            </form>
          )}

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Artisan Clusters</h2>
            <DataTable
              columns={[
                { key: 'code', header: 'Code', render: (r) => <strong>{r.code}</strong> },
                { key: 'name', header: 'Cluster Name', render: (r) => r.name },
                { key: 'region', header: 'Region', render: (r) => r.region ?? '-' },
                {
                  key: 'status',
                  header: 'Status',
                  render: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} />,
                },
              ]}
              rows={clusters}
              rowKey={(r) => r.id}
              loading={loading}
              error={null}
            />
          </div>
        </>
      )}

      {tab === 'users' && canManage && (
        <>
          <form
            className="card"
            onSubmit={(e) => {
              void handleCreateUser(e);
            }}
          >
            <h3 style={{ marginTop: 0 }}>Provision Staff User Account</h3>
            <div className="form-grid">
              <label className="field">
                Full Name *
                <input
                  required
                  value={userFullName}
                  onChange={(e) => {
                    setUserFullName(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Email *
                <input
                  type="email"
                  required
                  value={userEmail}
                  onChange={(e) => {
                    setUserEmail(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Initial Password (min 8 chars) *
                <input
                  type="password"
                  required
                  minLength={8}
                  value={userPassword}
                  onChange={(e) => {
                    setUserPassword(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                RBAC Role *
                <select
                  required
                  value={userRoleId}
                  onChange={(e) => {
                    setUserRoleId(e.target.value);
                  }}
                >
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.code ?? role.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Cluster Assignment
                <select
                  value={userClusterId}
                  onChange={(e) => {
                    setUserClusterId(e.target.value);
                  }}
                >
                  <option value="">All Clusters / HQ</option>
                  {clusters.map((cluster) => (
                    <option key={cluster.id} value={cluster.id}>
                      {cluster.code} — {cluster.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <button type="submit" className="btn">
              Create User
            </button>
          </form>

          <div className="card">
            <h2 style={{ marginTop: 0 }}>Organizational Users</h2>
            <DataTable
              columns={[
                { key: 'fullName', header: 'Name', render: (u) => <strong>{u.fullName}</strong> },
                { key: 'email', header: 'Email', render: (u) => u.email },
                {
                  key: 'role',
                  header: 'Role',
                  render: (u) => <StatusBadge status={u.role.code ?? u.role.name} />,
                },
                {
                  key: 'cluster',
                  header: 'Cluster Scope',
                  render: (u) => (u.cluster ? `${u.cluster.code} (${u.cluster.name})` : 'HQ / All'),
                },
                {
                  key: 'status',
                  header: 'Status',
                  render: (u) => <StatusBadge status={u.isActive ? 'ACTIVE' : 'INACTIVE'} />,
                },
              ]}
              rows={users}
              rowKey={(u) => u.id}
              loading={loading}
              error={null}
            />
          </div>
        </>
      )}

      {tab === 'audit' && canManage && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Immutable Audit Trail</h2>
          <DataTable
            columns={[
              {
                key: 'occurredAt',
                header: 'Timestamp',
                render: (a) => {
                  const ts = a.occurredAt ?? a.createdAt;
                  return ts ? new Date(ts).toLocaleString() : '-';
                },
              },
              { key: 'action', header: 'Action', render: (a) => <StatusBadge status={a.action} /> },
              {
                key: 'entity',
                header: 'Entity',
                render: (a) => `${a.entityType} (${a.entityId.slice(0, 12)})`,
              },
              {
                key: 'details',
                header: 'Details',
                render: (a) => (a.changes ? JSON.stringify(a.changes) : '-'),
              },
              {
                key: 'user',
                header: 'Actor',
                render: (a) => {
                  const person = a.actor ?? a.user;
                  return person ? `${person.fullName} (${person.email})` : 'System';
                },
              },
            ]}
            rows={auditLogs}
            rowKey={(a) => a.id}
            loading={loading}
            error={null}
          />
        </div>
      )}
    </div>
  );
}
