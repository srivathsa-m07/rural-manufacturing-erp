import type { PaginationMeta } from '@kottravai/shared';
import { useMemo, useState, type ReactNode } from 'react';
import { IconAlertTriangle, IconChevronLeft, IconChevronRight, IconFileText } from './Icons.tsx';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  hideable?: boolean;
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
  selectable?: boolean;
  selectedKeys?: ReadonlySet<string>;
  onSelectionChange?: (next: Set<string>) => void;
  bulkActions?: ReactNode;
  showColumnToggle?: boolean;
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
  selectable = false,
  selectedKeys,
  onSelectionChange,
  bulkActions,
  showColumnToggle = false,
}: DataTableProps<T>) {
  const [sortState, setSortState] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => new Set());
  const [colMenuOpen, setColMenuOpen] = useState(false);

  const visibleColumns = useMemo(
    () => columns.filter((col) => !hiddenCols.has(col.key)),
    [columns, hiddenCols],
  );

  const sortedRows = useMemo(() => {
    if (!sortState) return rows;
    const col = columns.find((c) => c.key === sortState.key);
    if (!col || !col.sortValue) return rows;
    const getVal = col.sortValue;
    const copy = [...rows];
    copy.sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      if (va < vb) return sortState.dir === 'asc' ? -1 : 1;
      if (va > vb) return sortState.dir === 'asc' ? 1 : -1;
      return 0;
    });
    return copy;
  }, [columns, rows, sortState]);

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

  const allSelected =
    selectable &&
    selectedKeys !== undefined &&
    sortedRows.length > 0 &&
    sortedRows.every((r) => selectedKeys.has(rowKey(r)));

  const toggleAll = () => {
    if (!onSelectionChange) return;
    if (allSelected) {
      onSelectionChange(new Set());
    } else {
      onSelectionChange(new Set(sortedRows.map((r) => rowKey(r))));
    }
  };

  const toggleRow = (key: string) => {
    if (!onSelectionChange || !selectedKeys) return;
    const next = new Set(selectedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectionChange(next);
  };

  const toggleSort = (col: Column<T>) => {
    if (!col.sortable || !col.sortValue) return;
    setSortState((prev) => {
      if (!prev || prev.key !== col.key) return { key: col.key, dir: 'asc' };
      if (prev.dir === 'asc') return { key: col.key, dir: 'desc' };
      return null;
    });
  };

  return (
    <div>
      {(showColumnToggle || (selectable && selectedKeys && selectedKeys.size > 0)) && (
        <div className="table-toolbar">
          {selectable && selectedKeys && selectedKeys.size > 0 ? (
            <div className="table-bulk-bar">
              <span>
                <strong>{selectedKeys.size}</strong> selected
              </span>
              {bulkActions}
            </div>
          ) : (
            <div />
          )}

          {showColumnToggle && (
            <div className="table-col-toggle">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setColMenuOpen((prev) => !prev)}
              >
                Columns
              </button>
              {colMenuOpen && (
                <div className="table-col-menu">
                  {columns.map((col) => (
                    <label key={col.key} className="table-col-option">
                      <input
                        type="checkbox"
                        checked={!hiddenCols.has(col.key)}
                        onChange={() => {
                          setHiddenCols((prev) => {
                            const next = new Set(prev);
                            if (next.has(col.key)) next.delete(col.key);
                            else next.add(col.key);
                            return next;
                          });
                        }}
                      />
                      <span>{col.header}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="table-wrap table-sticky-head">
        <table>
          <thead>
            <tr>
              {selectable && (
                <th style={{ width: 38 }}>
                  <input
                    type="checkbox"
                    aria-label="Select all rows"
                    checked={allSelected}
                    onChange={toggleAll}
                  />
                </th>
              )}
              {visibleColumns.map((col) => {
                const isSorted = sortState?.key === col.key;
                return (
                  <th key={col.key}>
                    {col.sortable && col.sortValue ? (
                      <button
                        type="button"
                        className="table-sort-btn"
                        onClick={() => toggleSort(col)}
                      >
                        <span>{col.header}</span>
                        <span className="table-sort-indicator" aria-hidden="true">
                          {isSorted ? (sortState.dir === 'asc' ? '▲' : '▼') : '⇅'}
                        </span>
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row) => {
              const key = rowKey(row);
              const isSelected = selectable && selectedKeys?.has(key);
              return (
                <tr key={key} className={isSelected ? 'is-selected' : undefined}>
                  {selectable && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select row ${key}`}
                        checked={Boolean(isSelected)}
                        onChange={() => toggleRow(key)}
                      />
                    </td>
                  )}
                  {visibleColumns.map((col) => (
                    <td key={col.key}>{col.render(row)}</td>
                  ))}
                </tr>
              );
            })}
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
