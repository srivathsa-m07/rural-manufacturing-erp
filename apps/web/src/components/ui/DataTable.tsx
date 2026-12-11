import type { PaginationMeta } from '@kottravai/shared';
import type { ReactNode } from 'react';
import { IconAlertTriangle, IconChevronLeft, IconChevronRight, IconFileText } from './Icons.tsx';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  loading: boolean;
  error: string | null;
  emptyMessage?: string;
  meta?: PaginationMeta;
  onPageChange?: (page: number) => void;
  emptyAction?: ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  emptyMessage = 'No records found.',
  meta,
  onPageChange,
  emptyAction,
}: DataTableProps<T>) {
  if (loading) {
    return (
      <div className="table-skeleton" aria-busy="true" aria-label="Loading records">
        <div className="skeleton-row skeleton-head" />
        <div className="skeleton-row" />
        <div className="skeleton-row" />
        <div className="skeleton-row" />
        <div className="skeleton-row short" />
      </div>
    );
  }
  if (error) {
    return (
      <div className="alert-error" role="alert">
        <IconAlertTriangle size={17} />
        <span>{error}</span>
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="table-empty-state">
        <div className="table-empty-icon">
          <IconFileText size={20} />
        </div>
        <p>{emptyMessage}</p>
        {emptyAction}
      </div>
    );
  }

  return (
    <div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key}>{col.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((col) => (
                  <td key={col.key}>{col.render(row)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {meta && meta.totalPages > 1 && onPageChange && (
        <div className="table-pagination">
          <span className="table-pagination-info">
            Showing page <strong>{meta.page}</strong> of <strong>{meta.totalPages}</strong> (
            {meta.total} total)
          </span>
          <div className="table-pagination-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={meta.page <= 1}
              onClick={() => {
                onPageChange(meta.page - 1);
              }}
            >
              <IconChevronLeft size={14} /> Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={meta.page >= meta.totalPages}
              onClick={() => {
                onPageChange(meta.page + 1);
              }}
            >
              Next <IconChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
