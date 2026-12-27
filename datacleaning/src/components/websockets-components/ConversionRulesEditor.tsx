'use client';

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { FiPlus, FiSkipForward, FiTrash2 } from "react-icons/fi";

export type ConversionRule = {
  attribute: string;
  operator: string;
  match_category: string;
  unit: string;
  factor: string;
};

type Props = {
  attributes: string[];
  categoricalAttributes: string[];
  attributeValues: Record<string, string[]>;
  operators: string[];
  units: string[];
  disabled: boolean;
  onSubmit: (rules: ConversionRule[], display: string) => void;
};

type RuleRow = ConversionRule & { id: number };

const emptyRule = (id: number, attribute: string, operator: string, values: Record<string, string[]>, units: string[]): RuleRow => ({
  id,
  attribute,
  operator,
  match_category: values[attribute]?.[0] ?? "",
  unit: units[0] ?? "",
  factor: "",
});

export default function ConversionRulesEditor({ attributes, categoricalAttributes, attributeValues, operators, units, disabled, onSubmit }: Props) {
  const [rows, setRows] = useState<RuleRow[]>([emptyRule(1, attributes[0] ?? "", "==", attributeValues, units)]);
  const [nextId, setNextId] = useState(2);
  const [error, setError] = useState("");

  const updateRow = (id: number, field: keyof ConversionRule, value: string) => {
    setRows((current) => current.map((row) => {
      if (row.id !== id) return row;
      const next = { ...row, [field]: value };
      if (field === "attribute") next.match_category = attributeValues[value]?.[0] ?? "";
      return next;
    }));
    if (error) setError("");
  };

  const addRow = () => {
    setRows((current) => [...current, emptyRule(nextId, attributes[0] ?? "", "==", attributeValues, units)]);
    setNextId((current) => current + 1);
  };

  const onRowKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    if (event.key === "Enter" && event.shiftKey) {
      event.preventDefault();
      addRow();
    }
  };

  const submitRules = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const rules: ConversionRule[] = [];
    for (const row of rows) {
      const isBlank = !row.match_category.trim() && !row.factor.trim();
      if (isBlank) continue;
      if (!row.attribute || !row.match_category.trim() || !row.factor.trim()) {
        setError("Complete the attribute, match category, and conversion factor for each rule, or remove the blank row.");
        return;
      }
      if (!Number.isFinite(Number(row.factor))) {
        setError(`Conversion factor "${row.factor}" must be a number.`);
        return;
      }
      rules.push({
        attribute: row.attribute,
        operator: row.operator,
        match_category: row.match_category.trim(),
        unit: row.unit,
        factor: row.factor.trim(),
      });
    }
    const display = rules.length
      ? rules.map((rule) => `${rule.attribute} ${rule.operator} ${rule.match_category} | ${rule.unit || "no unit"} => factor ${rule.factor}`).join("\n")
      : "No conversion factor rules; use factor 1 for all values";
    onSubmit(rules, display);
  };

  const skip = () => onSubmit([], "Skipped conversion factor rules; used regular numeric parsing");

  return (
    <form onSubmit={submitRules} className="mt-4 rounded-xl border border-border-dark bg-background2-dark/70 p-3 sm:p-4">
      <div className="mb-3">
        <h3 className="text-sm font-medium text-primary-headings-dark">Match an attribute and unit to a factor</h3>
        <p className="mt-1 text-xs leading-5 text-placeholder-dark">Both the attribute condition and extracted unit must match. Rules run top to bottom; unmatched values use factor 1. Use Skip to apply no extra factors.</p>
      </div>

      <div className="space-y-2">
        <div className="hidden grid-cols-[minmax(7rem,1fr)_4.5rem_minmax(7rem,1.1fr)_minmax(6rem,0.8fr)_minmax(6rem,0.8fr)_2.5rem] gap-2 px-1 text-[11px] font-medium uppercase tracking-wide text-placeholder-dark sm:grid">
          <span>Attribute</span><span>Operator</span><span>Match Category</span><span>Unit</span><span>Conversion Factor</span><span />
        </div>
        {rows.map((row, index) => {
          const categorySelect = categoricalAttributes.includes(row.attribute);
          const categoryOptions = attributeValues[row.attribute] ?? [];
          return (
            <div key={row.id} className="grid grid-cols-2 gap-2 rounded-xl border border-border-dark p-2 sm:grid-cols-[minmax(7rem,1fr)_4.5rem_minmax(7rem,1.1fr)_minmax(6rem,0.8fr)_minmax(6rem,0.8fr)_2.5rem] sm:border-0 sm:bg-background-dark sm:p-2">
              <label className="col-span-2 min-w-0 sm:col-span-1">
                <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Attribute</span>
                <select aria-label={`Rule ${index + 1} attribute`} value={row.attribute} disabled={disabled} onChange={(event) => updateRow(row.id, "attribute", event.target.value)} className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none focus:border-placeholder-dark disabled:opacity-50">
                  {attributes.map((attribute) => <option key={attribute} value={attribute}>{attribute}</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Operator</span>
                <select aria-label={`Rule ${index + 1} operator`} value={row.operator} disabled={disabled} onChange={(event) => updateRow(row.id, "operator", event.target.value)} className="w-full rounded-lg border border-border-dark bg-background-dark px-2 py-2.5 text-sm text-primary-headings-dark outline-none focus:border-placeholder-dark disabled:opacity-50">
                  {operators.map((operator) => <option key={operator} value={operator}>{operator}</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Match Category</span>
                {categorySelect ? (
                  <select aria-label={`Rule ${index + 1} match category`} value={row.match_category} disabled={disabled || !categoryOptions.length} onChange={(event) => updateRow(row.id, "match_category", event.target.value)} onKeyDown={onRowKeyDown} className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none focus:border-placeholder-dark disabled:opacity-50">
                    {categoryOptions.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                ) : (
                  <input aria-label={`Rule ${index + 1} match category or value`} value={row.match_category} disabled={disabled} onChange={(event) => updateRow(row.id, "match_category", event.target.value)} onKeyDown={onRowKeyDown} placeholder="category or number" className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark focus:border-placeholder-dark disabled:opacity-50" />
                )}
              </label>
              <label className="min-w-0">
                <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Unit from converted column</span>
                <select aria-label={`Rule ${index + 1} unit`} value={row.unit} disabled={disabled} onChange={(event) => updateRow(row.id, "unit", event.target.value)} onKeyDown={onRowKeyDown} className="w-full rounded-lg border border-border-dark bg-background-dark px-2 py-2.5 text-sm text-primary-headings-dark outline-none focus:border-placeholder-dark disabled:opacity-50">
                  {units.map((unit) => <option key={unit || "no-unit"} value={unit}>{unit || "No unit"}</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="mb-1 block text-[11px] text-placeholder-dark sm:hidden">Conversion Factor</span>
                <input aria-label={`Rule ${index + 1} conversion factor`} inputMode="decimal" value={row.factor} disabled={disabled} onChange={(event) => updateRow(row.id, "factor", event.target.value)} onKeyDown={onRowKeyDown} placeholder="e.g. 0.01" className="w-full rounded-lg border border-border-dark bg-background-dark px-2.5 py-2.5 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark focus:border-placeholder-dark disabled:opacity-50" />
              </label>
              <button type="button" aria-label={`Remove rule ${index + 1}`} disabled={disabled || rows.length === 1} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))} className="col-span-2 flex h-10 items-center justify-center rounded-lg text-placeholder-dark transition hover:bg-red-950/50 hover:text-red-300 disabled:opacity-30 sm:col-span-1" title="Remove rule"><FiTrash2 size={15} /></button>
            </div>
          );
        })}
      </div>

      {error && <p role="alert" className="mt-3 text-xs leading-5 text-red-300">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" disabled={disabled} onClick={addRow} className="inline-flex items-center gap-2 rounded-full border border-border-dark px-3.5 py-2 text-xs font-medium text-mutedheadings-dark transition hover:bg-background-dark disabled:opacity-50"><FiPlus size={14} /> Add row</button>
        <span className="text-[11px] text-placeholder-dark">Shift+Enter in a field adds a row</span>
        <div className="flex gap-2">
          <button type="button" disabled={disabled} onClick={skip} className="inline-flex items-center gap-2 rounded-full border border-border-dark px-3.5 py-2 text-xs font-medium text-mutedheadings-dark transition hover:bg-background-dark disabled:opacity-50"><FiSkipForward size={13} /> Skip</button>
          <button type="submit" disabled={disabled} className="rounded-full bg-buttons-dark px-4 py-2 text-xs font-medium text-background-dark transition hover:opacity-80 disabled:opacity-50">Apply factors</button>
        </div>
      </div>
    </form>
  );
}
