import { useEffect, useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { useAuth } from '../auth/auth-context.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';
import { DataTable } from '../components/ui/DataTable.tsx';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';

interface Cluster {
  id: string;
  code: string;
  name: string;
  region: string | null;
  isActive: boolean;
}

interface RoleItem {
  id: string;
  name: string;
  description?: string | null;
}

interface OrgUser {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  role: { id: string; name: string };
  cluster: { id: string; code: string; name: string } | null;
}

interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  user: { id: string; fullName: string; email: string } | null;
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
            if (rolesRes.data[0] && !userRoleId) {
              setUserRoleId(rolesRes.data[0].id);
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
  }, [canManage, userRoleId]);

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
      const res = await apiRequest<OrgUser>('/api/v1/org/users', {
        method: 'POST',
        body: JSON.stringify({
          email: userEmail.trim(),
          fullName: userFullName.trim(),
          password: userPassword,
          roleId: userRoleId,
          ...(userClusterId ? { clusterId: userClusterId } : {}),
        }),
      });
      setUsers((prev) => [...prev, res.data]);
      setUserEmail('');
      setUserFullName('');
      setUserPassword('');
      setUserClusterId('');
      setSuccess('User created.');
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create user.');
    }
  }

  return (
    <div>
      <AlertBanner kind="error" message={error} />
      <AlertBanner kind="success" message={success} />

      <div className="tabs" style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        <button
          type="button"
          className={tab === 'clusters' ? 'btn' : 'btn btn-secondary'}
          onClick={() => {
            setTab('clusters');
          }}
        >
          Clusters
        </button>
        {canManage && (
          <>
            <button
              type="button"
              className={tab === 'users' ? 'btn' : 'btn btn-secondary'}
              onClick={() => {
                setTab('users');
              }}
            >
              Users
            </button>
            <button
              type="button"
              className={tab === 'audit' ? 'btn' : 'btn btn-secondary'}
              onClick={() => {
                setTab('audit');
              }}
            >
              Audit Logs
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
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                    }}
                  />
                </label>
                <label className="field">
                  Name *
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
                { key: 'code', header: 'Code', render: (r) => r.code },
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
            <h3 style={{ marginTop: 0 }}>Create User</h3>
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
                Password *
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
                Role *
                <select
                  required
                  value={userRoleId}
                  onChange={(e) => {
                    setUserRoleId(e.target.value);
                  }}
                >
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Cluster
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
            <h2 style={{ marginTop: 0 }}>Users</h2>
            <DataTable
              columns={[
                { key: 'fullName', header: 'Name', render: (u) => u.fullName },
                { key: 'email', header: 'Email', render: (u) => u.email },
                { key: 'role', header: 'Role', render: (u) => u.role.name },
                {
                  key: 'cluster',
                  header: 'Cluster',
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
          <h2 style={{ marginTop: 0 }}>Audit Logs</h2>
          <DataTable
            columns={[
              {
                key: 'createdAt',
                header: 'Timestamp',
                render: (a) => new Date(a.createdAt).toLocaleString(),
              },
              { key: 'action', header: 'Action', render: (a) => a.action },
              { key: 'entity', header: 'Entity', render: (a) => `${a.entityType} (${a.entityId})` },
              {
                key: 'user',
                header: 'User',
                render: (a) => (a.user ? `${a.user.fullName} (${a.user.email})` : 'System'),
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
