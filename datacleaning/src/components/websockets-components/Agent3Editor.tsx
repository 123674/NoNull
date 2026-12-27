'use client';

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { FiPlus, FiTrash2 } from "react-icons/fi";

export type DerivedRule = { name: string; column1: string; operator: string; column2: string };
export type ColumnBound = { column: string; lower: string; upper: string };

type Props = {
  mode: "derived_columns" | "column_bounds";
  attributes: string[];
  operators: string[];
  bounds?: ColumnBound[];
  disabled: boolean;
  onSubmit: (value: DerivedRule[] | ColumnBound[], display: string) => void;
};

type DerivedRow = DerivedRule & { id: number };
type BoundRow = ColumnBound & { id: number };

const freshDerived = (id: number, firstAttribute: string): DerivedRow => ({ id, name: "", column1: firstAttribute, operator: "+", column2: "" });

export default function Agent3Editor({ mode, attributes, operators, bounds = [], disabled, onSubmit }: Props) {
  const [derivedRows, setDerivedRows] = useState<DerivedRow[]>([freshDerived(1, attributes[0] ?? "")]);
  const [boundRows, setBoundRows] = useState<BoundRow[]>(bounds.map((bound, index) => ({ ...bound, id: index + 1 })));
  const [nextId, setNextId] = useState(Math.max(bounds.length + 1, 2));
  const [error, setError] = useState("");

  const addDerivedRow = () => {
    setDerivedRows((current) => [...current, freshDerived(nextId, attributes[0] ?? "")]);
    setNextId((current) => current + 1);
  };

  const onDerivedKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && event.shiftKey) {
      event.preventDefault();
      addDerivedRow();
    }
  };

  const submitDerived = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result: DerivedRule[] = [];
    const names = new Set<string>();
    for (const row of derivedRows) {
      const isBlank = !row.name.trim() && !row.column2.trim();
      if (isBlank) continue;
      const name = row.name.trim().toLowerCase();
      if (!name || !row.column1.trim() || !row.column2.trim()) {
        setError("Complete the derived name, Column 1, and Column 2 or value, or remove the blank row.");
        return;
      }
      if (attributes.includes(name) || names.has(name)) {
        setError(`The derived column name "${name}" already exists. Use a unique name.`);
        return;
      }
      names.add(name);
      result.push({ name, column1: row.column1.trim(), operator: row.operator, column2: row.column2.trim() });
    }
    const display = result.length
      ? result.map((rule) => `${rule.name} = ${rule.column1} ${rule.operator} ${rule.column2}`).join("\n")
      : "No derived columns";
    onSubmit(result, display);
  };

  const updateBound = (id: number, field: "lower" | "upper", value: string) => {
    setBoundRows((current) => current.map((row) => row.id === id ? { ...row, [field]: value } : row));
    if (error) setError("");
  };

  const submitBounds = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = boundRows.map(({ column, lower, upper }) => ({ column, lower: lower.trim(), upper: upper.trim() }));
    for (const bound of result) {
      const lower = bound.lower && !["null", "none"].includes(bound.lower.toLowerCase()) ? Number(bound.lower) : null;
      const upper = bound.upper && !["null", "none"].includes(bound.upper.toLowerCase()) ? Number(bound.upper) : null;
      if ((lower !== null && !Number.isFinite(lower)) || (upper !== null && !Number.isFinite(upper))) {
        setError(`Bounds for "${bound.column}" must be numeric, null, or blank.`);
        return;
      }
      if (lower !== null && upper !== null && lower > upper) {
        setError(`The lower bound for "${bound.column}" cannot be greater than its upper bound.`);
        return;
      }
    }
    const display = result.map((bound) => `${bound.column}: ${bound.lower || "none"}, ${bound.upper || "none"}`).join("\n");
    onSubmit(result, display || "No numeric bounds");
  };

  if (mode === "column_bounds") {
    return (
      <form onSubmit={submitBounds} className="mt-4 rounded-xl border border-border-dark bg-background2-dark/70 p-3 sm:p-4">
        <div className="mb-3">
          <h3 className="text-sm font-medium text-primary-headings-dark">Allowed numeric ranges</h3>
          <p className="mt-1 text-xs leading-5 text-placeholder-dark">The table above shows current minima and maxima. Rows beyond these limits will be removed. Clear a bound to leave that side unrestricted.</p>
        </div>
        <div className="space-y-2">
          {boundRows.map((row) => (
            <div key={row.id} className="grid grid-cols-2 gap-2 rounded-xl border border-border-dark p-2 sm:grid-cols-[minmax(8rem,1fr)_1fr_1fr] sm:border-0 sm:bg-background-dark">
              <span className="col-span-2 self-center px-1 text-sm font-medium text-primary-headings-dark sm:col-span-1">{row.column}</span>
              <label className="min-w-0">
                <span className="mb-1 block text-[11px] text-placeholder-dark">Lower bound</span>
                <input aria-label={`${row.column} lower bound`} value={row.lower} disabled={disabled} onChange={(event) => updateBound(row.id, "lower", event.target.value)} placeholder="No lower limit" className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark focus:border-placeholder-dark disabled:opacity-50" />
              </label>
              <label className="min-w-0">
                <span className="mb-1 block text-[11px] text-placeholder-dark">Upper bound</span>
                <input aria-label={`${row.column} upper bound`} value={row.upper} disabled={disabled} onChange={(event) => updateBound(row.id, "upper", event.target.value)} placeholder="No upper limit" className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark focus:border-placeholder-dark disabled:opacity-50" />
              </label>
            </div>
          ))}
        </div>
        {error && <p role="alert" className="mt-3 text-xs leading-5 text-red-300">{error}</p>}
        <div className="mt-3 flex justify-end">
          <button type="submit" disabled={disabled} className="rounded-full bg-buttons-dark px-4 py-2 text-xs font-medium text-background-dark transition hover:opacity-80 disabled:opacity-50">Apply bounds</button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={submitDerived} className="mt-4 rounded-xl border border-border-dark bg-background2-dark/70 p-3 sm:p-4">
      <div className="mb-3">
        <h3 className="text-sm font-medium text-primary-headings-dark">Derived columns</h3>
        <p className="mt-1 text-xs leading-5 text-placeholder-dark">Use an existing column or a numeric value in Column 2. Rows run from top to bottom, so later rows can use earlier derived columns. Division by zero produces null.</p>
      </div>
      <datalist id="derived-column-options">{attributes.map((attribute) => <option key={attribute} value={attribute} />)}</datalist>
      <div className="hidden grid-cols-[minmax(7rem,1fr)_minmax(7rem,1fr)_5rem_minmax(7rem,1fr)_2.5rem] gap-2 px-1 text-[11px] font-medium uppercase tracking-wide text-placeholder-dark sm:grid">
        <span>Derived Column</span><span>Column 1</span><span>Operator</span><span>Column 2 / Value</span><span />
      </div>
      <div className="space-y-2">
        {derivedRows.map((row, index) => (
          <div key={row.id} className="grid grid-cols-2 gap-2 rounded-xl border border-border-dark p-2 sm:grid-cols-[minmax(7rem,1fr)_minmax(7rem,1fr)_5rem_minmax(7rem,1fr)_2.5rem] sm:border-0 sm:bg-background-dark sm:p-2">
            <label className="col-span-2 min-w-0 sm:col-span-1">
              <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Derived Column</span>
              <input aria-label={`Derived column ${index + 1} name`} value={row.name} disabled={disabled} onChange={(event) => setDerivedRows((current) => current.map((item) => item.id === row.id ? { ...item, name: event.target.value } : item))} onKeyDown={onDerivedKeyDown} placeholder="e.g. total" className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark focus:border-placeholder-dark disabled:opacity-50" />
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Column 1</span>
              <input aria-label={`Derived column ${index + 1} first attribute`} list="derived-column-options" value={row.column1} disabled={disabled} onChange={(event) => setDerivedRows((current) => current.map((item) => item.id === row.id ? { ...item, column1: event.target.value } : item))} onKeyDown={onDerivedKeyDown} className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none focus:border-placeholder-dark disabled:opacity-50" />
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Operator</span>
              <select aria-label={`Derived column ${index + 1} operator`} value={row.operator} disabled={disabled} onChange={(event) => setDerivedRows((current) => current.map((item) => item.id === row.id ? { ...item, operator: event.target.value } : item))} className="w-full rounded-lg border border-border-dark bg-background-dark px-2 py-2.5 text-sm text-primary-headings-dark outline-none focus:border-placeholder-dark disabled:opacity-50">
                {operators.map((operator) => <option key={operator} value={operator}>{operator}</option>)}
              </select>
            </label>
            <label className="min-w-0">
              <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Column 2 / Value</span>
              <input aria-label={`Derived column ${index + 1} second attribute or value`} list="derived-column-options" value={row.column2} disabled={disabled} onChange={(event) => setDerivedRows((current) => current.map((item) => item.id === row.id ? { ...item, column2: event.target.value } : item))} onKeyDown={onDerivedKeyDown} placeholder="column or value" className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark focus:border-placeholder-dark disabled:opacity-50" />
            </label>
            <button type="button" aria-label={`Remove derived column rule ${index + 1}`} disabled={disabled || derivedRows.length === 1} onClick={() => setDerivedRows((current) => current.filter((item) => item.id !== row.id))} className="col-span-2 flex h-10 items-center justify-center rounded-lg text-placeholder-dark transition hover:bg-red-950/50 hover:text-red-300 disabled:opacity-30 sm:col-span-1" title="Remove row">
              <FiTrash2 size={15} />
            </button>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="mt-3 text-xs leading-5 text-red-300">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" disabled={disabled} onClick={addDerivedRow} className="inline-flex items-center gap-2 rounded-full border border-border-dark px-3.5 py-2 text-xs font-medium text-mutedheadings-dark transition hover:bg-background-dark disabled:opacity-50"><FiPlus size={14} /> Add row</button>
        <span className="text-[11px] text-placeholder-dark">Shift+Enter adds a row</span>
        <button type="submit" disabled={disabled} className="rounded-full bg-buttons-dark px-4 py-2 text-xs font-medium text-background-dark transition hover:opacity-80 disabled:opacity-50">Create columns</button>
      </div>
    </form>
  );
}
