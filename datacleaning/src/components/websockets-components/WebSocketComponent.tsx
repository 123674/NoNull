"use client";

import { BACKEND_WEBSOCKET, LOGO_LIGHT } from "@/lib/constants";
import { generateRandomNumber } from "@/lib/idgen";
import LoadingScreen from "@/components/widespread-components/LoadingScreen";
import ConversionRulesEditor, { type ConversionRule } from "@/components/websockets-components/ConversionRulesEditor";
import Agent3Editor, { type ColumnBound, type DerivedRule } from "@/components/websockets-components/Agent3Editor";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { IoSend } from "react-icons/io5";
import z from "zod";
import ErrorMessageDiv from "../widespread-components/ErrorMessageDiv";
import Image from "next/image";

interface ChatMessage {
    type: "progress" | "question" | "confirmation" | "table" | "table_question" | "download" | "user_response";
    progress?: string;
    prompt?: string;
    options?: ConversionRuleOptions | string[] | null;
    data?: { columns: string[]; rows: any[][] };
    time: Date;
    id: string;
    multivalue?: boolean | null;
    filename?: string;
    url?: string;
    response?: string;
}

type PendingQuestion = {
    id: string;
    agent: number;
    type: "question" | "confirmation" | "table_question";
    prompt?: string;
    options?: ConversionRuleOptions | string[] | null;
    multivalue?: boolean | null;
};

type TableOptions = { columns: string[]; rows: string[]; row_options: string[][]; defaults?: string[][] };
type ConversionRuleOptions = TableOptions & {
    mode?: "conversion_rules" | "derived_columns" | "column_bounds";
    attributes?: string[];
    operators?: string[];
    bounds?: ColumnBound[];
    categorical_attributes?: string[];
    attribute_values?: Record<string, string[]>;
    units?: string[];
};

const normalizedChoice = (value: string) => value.trim().replace(/^['"]|['"]$/g, "").replaceAll("_", " ").toLocaleLowerCase();

const matchChoice = (value: string, options: string[]) => {
    const normalized = normalizedChoice(value);
    return options.find((option) => normalizedChoice(option) === normalized);
};

const parseTableText = (text: string, table: TableOptions): { value?: Record<string, Record<string, string>>; error?: string } => {
    const dataColumns = table.columns.slice(1);
    const answers: Record<string, Record<string, string>> = {};
    const input = text.trim();

    const applyRow = (rowName: string, values: string[]) => {
        const row = table.rows.find((candidate) => normalizedChoice(candidate) === normalizedChoice(rowName));
        if (!row) return `I couldn't match "${rowName}" to a row. Use one of: ${table.rows.join(", ")}.`;
        if (values.length !== dataColumns.length) return `For "${row}", enter ${dataColumns.length} choice${dataColumns.length === 1 ? "" : "s"} for ${dataColumns.join(", ")}.`;

        const rowAnswer: Record<string, string> = {};
        for (let index = 0; index < dataColumns.length; index += 1) {
            const choices = table.row_options[index] ?? [];
            const choice = matchChoice(values[index], choices);
            if (!choice) return `"${values[index]}" is not an available choice for ${dataColumns[index]} in "${row}". Options: ${choices.join(", ")}.`;
            rowAnswer[dataColumns[index].replaceAll(" ", "_")] = choice;
        }
        answers[row.replaceAll(" ", "_")] = rowAnswer;
        return undefined;
    };

    if (input.startsWith("{")) {
        try {
            const parsed: unknown = JSON.parse(input);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { error: "Enter a JSON object with one entry per row." };
            for (const row of table.rows) {
                const rowKey = row.replaceAll(" ", "_");
                const sourceRow = (parsed as Record<string, unknown>)[rowKey] ?? (parsed as Record<string, unknown>)[row];
                if (!sourceRow || typeof sourceRow !== "object" || Array.isArray(sourceRow)) return { error: `Add a choice object for "${row}".` };
                const rowValues = sourceRow as Record<string, unknown>;
                const values = dataColumns.map((column) => String(rowValues[column.replaceAll(" ", "_")] ?? rowValues[column] ?? ""));
                const error = applyRow(row, values);
                if (error) return { error };
            }
            return { value: answers };
        } catch {
            return { error: "That JSON could not be read. Use row: choice, or a valid JSON object." };
        }
    }

    const lines = input.split(/[\n;]+/).map((line) => line.trim()).filter(Boolean);
    for (const line of lines) {
        let rowName: string;
        let choiceText: string;
        const colonIndex = line.indexOf(":");
        if (colonIndex >= 0) {
            rowName = line.slice(0, colonIndex).trim();
            choiceText = line.slice(colonIndex + 1).trim();
        } else if (table.rows.length === 1) {
            rowName = table.rows[0];
            choiceText = line;
        } else {
            return { error: `Name each row as "row: choice". Rows: ${table.rows.join(", ")}.` };
        }

        let values: string[];
        if (dataColumns.length > 1 && choiceText.includes("=")) {
            const namedValues = new Map<string, string>();
            for (const assignment of choiceText.split(",")) {
                const equalsIndex = assignment.indexOf("=");
                if (equalsIndex < 0) return { error: "Use column=value for every choice in this row." };
                namedValues.set(normalizedChoice(assignment.slice(0, equalsIndex)), assignment.slice(equalsIndex + 1).trim());
            }
            values = dataColumns.map((column) => namedValues.get(normalizedChoice(column)) ?? "");
        } else {
            values = dataColumns.length === 1
                ? [choiceText]
                : choiceText.split(",").map((value) => value.trim());
        }
        const error = applyRow(rowName, values);
        if (error) return { error };
    }

    const missingRows = table.rows.filter((row) => !answers[row.replaceAll(" ", "_")]);
    if (missingRows.length) return { error: `Add a choice for every row. Still needed: ${missingRows.join(", ")}.` };
    return { value: answers };
};

const parseConversionRulesText = (text: string, options: ConversionRuleOptions): { value?: ConversionRule[]; error?: string } => {
    const rules: ConversionRule[] = [];
    const attributes = options.attributes ?? [];
    const operators = options.operators ?? ["==", "!=", "<", ">", "<=", ">="];
    const units = options.units ?? [""];
    if (["skip", "none"].includes(text.trim().toLocaleLowerCase())) return { value: rules };
    for (const line of text.split("\n").map((item) => item.trim()).filter(Boolean)) {
        const match = line.match(/^(.+?)\s*(<=|>=|==|!=|<|>)\s*(.*?)\s*\|\s*(.*?)\s*=>\s*(.*?)\s*$/);
        if (!match) return { error: `Use "attribute operator match_category | unit => factor", for example "plan == premium | $ => 0.01". Invalid line: ${line}` };
        const [, rawAttribute, operator, rawCategory, rawUnit, rawFactor] = match;
        const attribute = attributes.find((item) => item.toLocaleLowerCase() === rawAttribute.trim().toLocaleLowerCase());
        if (!attribute) return { error: `Unknown attribute "${rawAttribute.trim()}". Choose from: ${attributes.join(", ")}.` };
        if (!operators.includes(operator)) return { error: `Operator "${operator}" is not supported.` };
        const category = rawCategory.trim();
        if (!category) return { error: `Add a match category for "${attribute}".` };
        if (options.categorical_attributes?.includes(attribute)) {
            const categoryOptions = options.attribute_values?.[attribute] ?? [];
            const selected = matchChoice(category, categoryOptions);
            if (!selected) return { error: `Choose a listed category for "${attribute}": ${categoryOptions.join(", ")}.` };
        }
        const unitText = rawUnit.trim();
        const unit = ["none", "no unit"].includes(unitText.toLocaleLowerCase()) ? "" : unitText;
        if (!units.includes(unit)) return { error: `Unknown unit "${unitText}". Choose from: ${units.map((item) => item || "No unit").join(", ")}.` };
        if (!rawFactor.trim() || !Number.isFinite(Number(rawFactor))) return { error: `Conversion factor "${rawFactor}" must be numeric.` };
        rules.push({
            attribute,
            operator,
            match_category: category,
            unit,
            factor: rawFactor.trim(),
        });
    }
    if (!rules.length && text.trim()) return { error: "Add a rule or type skip to use ordinary numeric parsing." };
    return { value: rules };
};

const parseDerivedColumnsText = (text: string, options: ConversionRuleOptions): { value?: DerivedRule[]; error?: string } => {
    const rules: DerivedRule[] = [];
    const available = new Map((options.attributes ?? []).map((column) => [column.toLocaleLowerCase(), column]));
    const operators = options.operators ?? ["+", "-", "*", "/", "<", ">", "<=", ">=", "==", "!="];
    for (const line of text.split("\n").map((item) => item.trim()).filter(Boolean)) {
        const match = line.match(/^(.+?)\s*=\s*(.+?)\s*(<=|>=|==|!=|[+\-*/<>])\s*(.*?)\s*$/);
        if (!match) return { error: `Use "new_column = column1 operator column2_or_value". Invalid line: ${line}` };
        const [, rawName, rawColumn1, operator, rawColumn2] = match;
        const name = rawName.trim().toLocaleLowerCase();
        const column1 = available.get(rawColumn1.trim().toLocaleLowerCase());
        if (!column1) return { error: `Column 1 "${rawColumn1.trim()}" is unavailable. Use an existing column or an earlier derived column.` };
        if (!operators.includes(operator)) return { error: `Operator "${operator}" is not supported.` };
        const rawSecond = rawColumn2.trim();
        if (!rawSecond) return { error: `Add Column 2 or a value for "${name}".` };
        const column2 = available.get(rawSecond.toLocaleLowerCase()) ?? rawSecond;
        if (["+", "-", "*", "/"].includes(operator) && !available.has(rawSecond.toLocaleLowerCase()) && !Number.isFinite(Number(rawSecond))) {
            return { error: `Arithmetic needs an existing numeric column or numeric value in Column 2 for "${name}".` };
        }
        if (!name || available.has(name)) return { error: `Derived column "${name}" is empty or already exists.` };
        rules.push({ name, column1, operator, column2 });
        available.set(name, name);
    }
    return { value: rules };
};

const parseColumnBoundsText = (text: string, options: ConversionRuleOptions): { value?: ColumnBound[]; error?: string } => {
    const rows = new Map<string, ColumnBound>();
    const allowed = options.rows ?? [];
    for (const line of text.split("\n").map((item) => item.trim()).filter(Boolean)) {
        const match = line.match(/^(.+?):\s*(.*?),\s*(.*?)\s*$/);
        if (!match) return { error: `Use "column: lower, upper" for each column. Invalid line: ${line}` };
        const [, rawColumn, rawLower, rawUpper] = match;
        const column = allowed.find((candidate) => candidate.toLocaleLowerCase() === rawColumn.trim().toLocaleLowerCase());
        if (!column) return { error: `Unknown numeric column "${rawColumn.trim()}". Choose from: ${allowed.join(", ")}.` };
        for (const [label, raw] of [["Lower", rawLower], ["Upper", rawUpper]]) {
            const value = raw.trim();
            if (value && !["none", "null"].includes(value.toLocaleLowerCase()) && !Number.isFinite(Number(value))) {
                return { error: `${label} bound for "${column}" must be numeric, null, or blank.` };
            }
        }
        const lower = rawLower.trim();
        const upper = rawUpper.trim();
        if (lower && upper && !["none", "null"].includes(lower.toLocaleLowerCase()) && !["none", "null"].includes(upper.toLocaleLowerCase()) && Number(lower) > Number(upper)) {
            return { error: `Lower bound for "${column}" cannot be greater than its upper bound.` };
        }
        rows.set(column, { column, lower, upper });
    }
    const missing = allowed.filter((column) => !rows.has(column));
    if (missing.length) return { error: `Add bounds for each numeric column, or type "none, none". Still needed: ${missing.join(", ")}.` };
    return { value: allowed.map((column) => rows.get(column)!) };
};

const AgentBackendSchema = z.object({ time: z.string(), agent: z.number(), id: z.hex().length(32) });
const ProgressSchema = z.object({ type: z.literal("progress"), progress: z.string() }).extend(AgentBackendSchema.shape);
const QuestionSchema = z.object({
    type: z.enum(["question", "confirmation"]),
    prompt: z.string(),
    options: z.array(z.string()).optional().nullable(),
    multivalue: z.boolean().optional().nullable(),
}).extend(AgentBackendSchema.shape);
const TableQuestionSchema = z.object({
    type: z.literal("table_question"),
    prompt: z.string(),
    options: z.object({
        columns: z.array(z.string()),
        rows: z.array(z.string()),
        row_options: z.array(z.array(z.string())),
        defaults: z.array(z.array(z.string())).optional(),
        mode: z.enum(["conversion_rules", "derived_columns", "column_bounds"]).optional(),
        attributes: z.array(z.string()).optional(),
        operators: z.array(z.string()).optional(),
        bounds: z.array(z.object({ column: z.string(), lower: z.string(), upper: z.string() })).optional(),
        categorical_attributes: z.array(z.string()).optional(),
        attribute_values: z.record(z.string(), z.array(z.string())).optional(),
        units: z.array(z.string()).optional(),
    }).optional().nullable(),
}).extend(AgentBackendSchema.shape);
const TableSchema = z.object({
    type: z.literal("table"),
    data: z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.any())) }),
}).extend(AgentBackendSchema.shape);
const DownloadSchema = z.object({ type: z.literal("download"), filename: z.string(), url: z.string() }).extend(AgentBackendSchema.shape);

const ValidFileObject = z.object({
    file_id: z.hex().length(32),
    method: z.enum(["kaggle", "csv"]),
    original_name: z.string(),
});

const WebSocketComponent = ({ projectid }: { projectid: string }) => {
    const wsRef = useRef<WebSocket | null>(null);
    const [filePath, setFilePath] = useState("train.csv");
    const [messages, setMessages] = useState<Record<number, ChatMessage[]>>({});
    const [pendingQuestion, setPendingQuestion] = useState<PendingQuestion | null>(null);
    const [isStarting, setIsStarting] = useState(true);
    const [answerText, setAnswerText] = useState("");
    const [answerError, setAnswerError] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        let disposed = false;
        let didOpen = false;
        let completed = false;
        let connectTimeout: ReturnType<typeof setTimeout> | undefined;
        let ws: WebSocket | undefined;
        try {
            const stored = localStorage.getItem("file-path");
            if (!stored) throw new Error("The uploaded file details could not be found. Please upload the file again.");
            const parsed = ValidFileObject.safeParse(JSON.parse(stored));
            if (!parsed.success || parsed.data.file_id !== projectid) {
                throw new Error("The file details are invalid or do not match this project. Please upload the file again.");
            }

            setFilePath(parsed.data.original_name);
            const backendUrl = BACKEND_WEBSOCKET.trim().replace(/^http/i, "ws").replace(/\/+$/, "");
            ws = new WebSocket(`${backendUrl}/websocket`);
            wsRef.current = ws;
            connectTimeout = setTimeout(() => {
                if (!disposed && !didOpen) {
                    setError("The data-cleaning connection is taking longer than expected. Check that the backend is running and NEXT_PUBLIC_BACKEND_WEBSOCKET points to it.");
                }
            }, 10000);
            ws.onopen = () => {
                if (disposed) {
                    ws?.close();
                    return;
                }
                didOpen = true;
                if (connectTimeout) clearTimeout(connectTimeout);
                setError("");
                try {
                    ws?.send(JSON.stringify({ type: "start", run_id: generateRandomNumber(8), op: "main", params: parsed.data }));
                } catch {
                    completed = true;
                    setError("The data-cleaning server connected, but the workflow could not be started. Please try again.");
                    setIsStarting(false);
                }
            };
            ws.onclose = (event) => {
                if (disposed) return;
                if (connectTimeout) clearTimeout(connectTimeout);
                setIsStarting(false);
                if (!completed) {
                    setError(didOpen
                        ? `The data-cleaning connection closed unexpectedly (code ${event.code}). Please try again.`
                        : `Could not open the data-cleaning connection (code ${event.code}). Check NEXT_PUBLIC_BACKEND_WEBSOCKET and restart the frontend.`);
                }
            };
            ws.onerror = () => {
                // Browsers expose no useful details here. The close event reports
                // whether the handshake failed or an open connection was lost.
            };
            ws.onmessage = (event: MessageEvent<string>) => {
                const raw = JSON.parse(event.data);
                if (raw.type === "done" || raw.type === "cancelled") {
                    completed = true;
                    setIsStarting(false);
                    return;
                }
                if (raw.type === "error") {
                    completed = true;
                    setError(raw.message ?? raw.progress ?? "The data-cleaning process failed.");
                    setIsStarting(false);
                    return;
                }
                setIsStarting(false);

                let msg: z.infer<typeof ProgressSchema> | z.infer<typeof QuestionSchema> | z.infer<typeof TableQuestionSchema> | z.infer<typeof TableSchema> | z.infer<typeof DownloadSchema>;
                if (raw.type === "progress") msg = ProgressSchema.parse(raw);
                else if (raw.type === "table") {
                    msg = TableSchema.parse(raw);
                    setIsStarting(false);
                } else if (raw.type === "table_question") msg = TableQuestionSchema.parse(raw);
                else if (raw.type === "download") msg = DownloadSchema.parse(raw);
                else msg = QuestionSchema.parse(raw);

                const agent = msg.agent;
                const date = new Date(msg.time);
                const chatMessage = { ...msg, time: date } as ChatMessage;
                setMessages((current) => ({ ...current, [agent]: [...(current[agent] ?? []), chatMessage] }));
                if (msg.type === "question" || msg.type === "confirmation" || msg.type === "table_question") {
                    setPendingQuestion({
                        id: msg.id,
                        agent,
                        type: msg.type,
                        prompt: msg.prompt,
                        options: "options" in msg ? msg.options : undefined,
                        multivalue: "multivalue" in msg ? msg.multivalue : undefined,
                    });
                    setAnswerError("");
                }
            };
            return () => {
                disposed = true;
                if (connectTimeout) clearTimeout(connectTimeout);
                ws?.close();
            };
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not load this project.");
            setIsStarting(false);
            return () => {
                disposed = true;
                if (connectTimeout) clearTimeout(connectTimeout);
                ws?.close();
            };
        }
    }, [projectid]);

    const sendAnswer = (question: PendingQuestion, value: unknown, display: string) => {
        if (pendingQuestion?.id !== question.id) return;
        if (wsRef.current?.readyState !== WebSocket.OPEN) {
            setAnswerError("The agent connection is closed. Reopen this project and try again.");
            return;
        }
        try {
            wsRef.current.send(JSON.stringify({ id: question.id, type: "answer", value }));
        } catch {
            setAnswerError("Your answer could not be sent. Please try again.");
            return;
        }
        setMessages((current) => ({
            ...current,
            [question.agent]: [...(current[question.agent] ?? []), {
                id: `answer-${question.id}`,
                type: "user_response",
                response: display,
                time: new Date(),
            }],
        }));
        setPendingQuestion(null);
        setAnswerText("");
        setAnswerError("");
    };

    const submitTextAnswer = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!pendingQuestion) return;
        const answer = answerText.trim();
        if (!answer) return;

        if (pendingQuestion.type === "confirmation") {
            const normalized = answer.toLocaleLowerCase();
            const confirmation = ["yes", "y", "true", "1"].includes(normalized)
                ? "yes"
                : ["no", "n", "false", "0"].includes(normalized)
                    ? "no"
                    : null;
            if (!confirmation) {
                setAnswerError("Type yes or no. You can also use true or false.");
                return;
            }
            sendAnswer(pendingQuestion, confirmation, answer);
            return;
        }

        if (pendingQuestion.type === "table_question" && pendingQuestion.options && !Array.isArray(pendingQuestion.options)) {
            if (pendingQuestion.options.mode === "conversion_rules") {
                const parsed = parseConversionRulesText(answer, pendingQuestion.options);
                if (!parsed.value) {
                    setAnswerError(parsed.error ?? "Check the rule format and try again.");
                    return;
                }
                sendAnswer(pendingQuestion, parsed.value, answer);
                return;
            }
            if (pendingQuestion.options.mode === "derived_columns") {
                const parsed = parseDerivedColumnsText(answer, pendingQuestion.options);
                if (!parsed.value) {
                    setAnswerError(parsed.error ?? "Check the derived column expression and try again.");
                    return;
                }
                sendAnswer(pendingQuestion, parsed.value, answer);
                return;
            }
            if (pendingQuestion.options.mode === "column_bounds") {
                const parsed = parseColumnBoundsText(answer, pendingQuestion.options);
                if (!parsed.value) {
                    setAnswerError(parsed.error ?? "Check the numeric bounds and try again.");
                    return;
                }
                sendAnswer(pendingQuestion, parsed.value, answer);
                return;
            }
            const parsed = parseTableText(answer, pendingQuestion.options);
            if (!parsed.value) {
                setAnswerError(parsed.error ?? "Check the row names and choices, then try again.");
                return;
            }
            sendAnswer(pendingQuestion, parsed.value, answer);
            return;
        }

        if (Array.isArray(pendingQuestion.options)) {
            const options = pendingQuestion.options;
            if (pendingQuestion.multivalue) {
                const normalized = answer.toLocaleLowerCase();
                const selected = normalized === "all"
                    ? options
                    : ["none", "skip", "no values"].includes(normalized)
                        ? []
                        : answer.split(/[\n,]+/).map((value) => value.trim()).filter(Boolean).map((value) => matchChoice(value, options));
                if (selected.some((choice) => !choice)) {
                    setAnswerError(`Use one or more listed choices, separated by commas. Available choices: ${options.join(", ")}.`);
                    return;
                }
                sendAnswer(pendingQuestion, selected, answer);
                return;
            }
            const choice = matchChoice(answer, options);
            if (!choice) {
                setAnswerError(`Choose one of the available options: ${options.join(", ")}.`);
                return;
            }
            sendAnswer(pendingQuestion, choice, answer);
            return;
        }

        sendAnswer(pendingQuestion, answer, answer);
    };

    const submitCheckboxAnswer = (event: FormEvent<HTMLFormElement>, question: PendingQuestion) => {
        event.preventDefault();
        const selected = new FormData(event.currentTarget).getAll("answer").map(String);
        sendAnswer(question, selected, selected.length ? selected.join(", ") : "No values selected");
    };

    const submitTableAnswer = (event: FormEvent<HTMLFormElement>, question: PendingQuestion, table: { columns: string[]; rows: string[]; row_options: string[][] }) => {
        event.preventDefault();
        const rowKeys = Object.fromEntries(table.rows.map((row, index) => [index, row.replaceAll(" ", "_")]));
        const colKeys = Object.fromEntries(table.columns.slice(1).map((column, index) => [index, column.replaceAll(" ", "_")]));
        const result: Record<string, Record<string, string>> = {};
        new FormData(event.currentTarget).forEach((value, key) => {
            const [rowIndex, colIndex] = key.split(" ");
            result[rowKeys[rowIndex]] = { ...result[rowKeys[rowIndex]], [colKeys[colIndex]]: String(value) };
        });
        const display = Object.entries(result).map(([row, values]) => `${row.replaceAll("_", " ")}: ${Object.entries(values).map(([key, value]) => `${key.replaceAll("_", " ")} = ${value}`).join(", ")}`).join("; ");
        sendAnswer(question, result, display || "Submitted choices");
    };

    const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
        }
    };

    const answerPlaceholder = !pendingQuestion
        ? "Waiting for an agent question..."
        : pendingQuestion.type === "confirmation"
            ? "Type yes/no"
            : pendingQuestion.type === "table_question"
                ? pendingQuestion.options && !Array.isArray(pendingQuestion.options) && pendingQuestion.options.mode === "conversion_rules"
                    ? "attribute operator category | unit => factor (one rule per line)..."
                    : pendingQuestion.options && !Array.isArray(pendingQuestion.options) && pendingQuestion.options.mode === "derived_columns"
                        ? "new_column = column1 operator column2_or_value..."
                        : pendingQuestion.options && !Array.isArray(pendingQuestion.options) && pendingQuestion.options.mode === "column_bounds"
                            ? "column: lower, upper (one column per line)..."
                            : "Type row: choice (one row per line)..."
                : pendingQuestion.multivalue
                    ? "Type choices separated by commas..."
                    : "Type your answer...";


    const answerGuide = pendingQuestion?.type === "table_question"
        ? pendingQuestion.options && !Array.isArray(pendingQuestion.options) && pendingQuestion.options.mode === "conversion_rules"
            ? "Enter one rule per line as attribute operator category | unit => factor. Example: plan == premium | $ => 0.01. Type skip to use factor 1."
            : pendingQuestion.options && !Array.isArray(pendingQuestion.options) && pendingQuestion.options.mode === "derived_columns"
                ? "Enter one expression per line, like total = price * quantity or is_adult = age >= 18. Earlier derived columns can be used in later lines."
                : pendingQuestion.options && !Array.isArray(pendingQuestion.options) && pendingQuestion.options.mode === "column_bounds"
                    ? "Enter one line per numeric column as column: lower, upper. Use none for an unrestricted bound."
                    : "Enter row: choice. For multiple columns, separate choices with commas or use Column=Choice pairs. Use Shift+Enter for another row."
        : pendingQuestion?.type === "confirmation"
            ? "Yes/no questions also accept true/false."
            : pendingQuestion?.multivalue
                ? "Enter one or more available choices separated by commas, or type all / none."
                : null;

    const tableChoiceGuide = pendingQuestion?.type === "table_question" && pendingQuestion.options && !Array.isArray(pendingQuestion.options) && !pendingQuestion.options.mode
        ? pendingQuestion.options.columns.slice(1).map((column, index) => `${column}: ${(pendingQuestion.options as TableOptions).row_options[index]?.join(" / ") ?? ""}`).join("; ")
        : null;

    return (
        <div className="min-h-screen relative bg-background-dark pb-28 font-Inter text-primary-headings-dark">
            <header className="fixed top-0 left-0 w-full border-b border-border-dark bg-background-dark">
                <nav className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-8">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link href="/" className="shrink-0 rounded-full bg-background2-dark px-3.5 py-2 text-sm font-semibold tracking-tight text-primary-headings-dark transition hover:bg-border-dark">NoNull</Link>
                        <span className="text-placeholder-dark">/</span>
                        <span className="truncate text-sm text-mutedheadings-dark">{filePath}</span>
                    </div>
                    <span className={`shrink-0 rounded-full border px-3 py-1.5 text-xs ${error ? "border-red-900 bg-red-950/40 text-red-300" : "border-border-dark bg-background2-dark text-mutedheadings-dark"}`}>
                        {error ? "Needs attention" : isStarting ? "Connecting to agents" : pendingQuestion ? "Waiting for you" : "Workspace active"}
                    </span>
                </nav>
            </header>
            {isStarting && !error && <LoadingScreen message="Connecting to the data-cleaning agents..." />}

            <main className="flex mt-10 w-full justify-center px-4 sm:px-8">
                <div className="w-full max-w-5xl py-5">
                    {error && <p role="alert" className="mt-2 rounded-xl border border-red-900 bg-red-950/40 p-4 text-sm leading-6 text-red-200">{error}</p>}
                    {Object.entries(messages).map(([agent, agentMessages]) => (
                        <section className="my-5 flex gap-3 sm:gap-4" key={agent}>
                            <div className="w-10 shrink-0 sm:w-10">
                                {/* <h2 className="whitespace-nowrap rounded-xl border border-border-dark bg-background2-dark px-2 py-2 text-center text-xs font-semibold text-mutedheadings-dark sm:text-sm">Agent {agent}</h2> */}
                                <Image width={32} height={32} src={LOGO_LIGHT} alt="" priority className="rounded-lg object-cover" />
                            </div>
                            <div className="min-w-0 flex-1 space-y-3 rounded-2xl border border-border-dark bg-background2-dark p-3 sm:p-4">
                                {agentMessages.map((msg) => {
                                    if (msg.type === "user_response") {
                                        return <div key={msg.id} className="flex justify-end"><div className="max-w-[85%] rounded-2xl bg-buttons-dark px-4 py-2 text-sm text-background-dark"><span className="mb-1 block text-xs opacity-60">You</span>{msg.response}</div></div>;
                                    }
                                    if (msg.type === "progress") return <p key={msg.id} className="text-sm leading-6 text-mutedheadings-dark">{msg.progress}</p>;
                                    if (msg.type === "question") {
                                        const question: PendingQuestion = { id: msg.id, agent: Number(agent), type: msg.type, prompt: msg.prompt, options: msg.options, multivalue: msg.multivalue };
                                        return (
                                            <div key={msg.id} className="rounded-xl border border-border-dark bg-background-dark p-4">
                                                <p className="mb-3 text-sm leading-6 text-primary-headings-dark">{msg.prompt}</p>
                                                {Array.isArray(msg.options) && msg.multivalue && (
                                                    <form onSubmit={(event) => submitCheckboxAnswer(event, question)} className="mt-2">
                                                        <button
                                                            type="button"
                                                            disabled={pendingQuestion?.id !== msg.id}
                                                            onClick={(event) => {
                                                                event.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[name="answer"]').forEach((checkbox) => {
                                                                    checkbox.checked = true;
                                                                });
                                                            }}
                                                            className="mb-2 rounded-full border border-border-dark px-3 py-1.5 text-xs font-medium text-mutedheadings-dark transition hover:bg-background2-dark disabled:opacity-50"
                                                        >
                                                            Select all
                                                        </button>
                                                        <div className="mb-3 max-h-64 overflow-y-auto rounded-lg border border-border-dark p-2">
                                                            {msg.options.map((option) => <label key={option} className="flex items-center gap-2 py-1.5 text-sm text-mutedheadings-dark"><input type="checkbox" name="answer" value={option} /><span>{option}</span></label>)}
                                                        </div>
                                                        <button disabled={pendingQuestion?.id !== msg.id} className="button-effects rounded-full bg-buttons-dark px-4 py-2 text-sm font-medium text-background-dark disabled:opacity-50" type="submit">Submit selected values</button>
                                                    </form>
                                                )}
                                            </div>
                                        );
                                    }
                                    if (msg.type === "confirmation") {
                                        const question: PendingQuestion = { id: msg.id, agent: Number(agent), type: msg.type, prompt: msg.prompt };
                                        return (
                                            <div key={msg.id} className="rounded-xl border border-border-dark bg-background-dark p-4">
                                                <p className="mb-3 text-sm leading-6">{msg.prompt}</p>
                                                <div className="flex gap-2">
                                                    {["yes", "no"].map((answer) => <button key={answer} type="button" disabled={pendingQuestion?.id !== msg.id} onClick={() => sendAnswer(question, answer, answer)} className="button-effects rounded-full bg-buttons-dark px-4 py-2 text-sm font-medium capitalize text-background-dark disabled:opacity-50">{answer}</button>)}
                                                </div>
                                            </div>
                                        );
                                    }
                                    if (msg.type === "table_question") {
                                        const table = msg.options;
                                        if (!table || Array.isArray(table)) return <p key={msg.id}>This question did not include choices.</p>;
                                        const question: PendingQuestion = { id: msg.id, agent: Number(agent), type: msg.type, prompt: msg.prompt, options: table };
                                        if (table.mode === "conversion_rules") {
                                            return (
                                                <div key={msg.id} className="rounded-xl border border-border-dark bg-background-dark p-4">
                                                    <p className="mb-1 text-sm leading-6">{msg.prompt}</p>
                                                    <ConversionRulesEditor
                                                        attributes={table.attributes ?? []}
                                                        categoricalAttributes={table.categorical_attributes ?? []}
                                                        attributeValues={table.attribute_values ?? {}}
                                                        operators={table.operators ?? ["==", "!=", "<", ">", "<=", ">="]}
                                                        units={table.units ?? [""]}
                                                        disabled={pendingQuestion?.id !== msg.id || wsRef.current?.readyState !== WebSocket.OPEN}
                                                        onSubmit={(rules, display) => sendAnswer(question, rules, display)}
                                                    />
                                                </div>
                                            );
                                        }
                                        if (table.mode === "derived_columns" || table.mode === "column_bounds") {
                                            return (
                                                <div key={msg.id} className="rounded-xl border border-border-dark bg-background-dark p-4">
                                                    <p className="mb-1 text-sm leading-6">{msg.prompt}</p>
                                                    <Agent3Editor
                                                        mode={table.mode}
                                                        attributes={table.attributes ?? []}
                                                        operators={table.operators ?? ["+", "-", "*", "/", "<", ">", "<=", ">=", "==", "!="]}
                                                        bounds={table.bounds ?? []}
                                                        disabled={pendingQuestion?.id !== msg.id || wsRef.current?.readyState !== WebSocket.OPEN}
                                                        onSubmit={(value, display) => sendAnswer(question, value, display)}
                                                    />
                                                </div>
                                            );
                                        }
                                        return (
                                            <div key={msg.id} className="rounded-xl border border-border-dark bg-background-dark p-4">
                                                <p className="mb-3 text-sm leading-6">{msg.prompt}</p>
                                                <form onSubmit={(event) => submitTableAnswer(event, question, table)}>
                                                    <div className="max-w-full overflow-x-auto">
                                                        <table className="w-max min-w-full table-auto border-collapse">
                                                            <thead><tr>{table.columns.map((column) => <th className="whitespace-nowrap border border-border-dark bg-background2-dark px-3 py-2 text-left text-xs font-semibold text-mutedheadings-dark" key={column}>{column}</th>)}</tr></thead>
                                                            <tbody>{table.rows.map((row, rowIndex) => (
                                                                <tr key={rowIndex}>
                                                                    <td className="whitespace-nowrap border border-border-dark px-3 py-2 text-sm">{row}</td>
                                                                    {table.columns.slice(1).map((_, columnIndex) => (
                                                                        <td className="whitespace-nowrap border border-border-dark px-3 py-2" key={`${rowIndex}-${columnIndex}`}>
                                                                            <select defaultValue={table.defaults?.[rowIndex]?.[columnIndex] ?? table.row_options[columnIndex]?.[0]} className="min-w-max rounded-lg border border-border-dark bg-background2-dark p-2 text-sm text-primary-headings-dark" name={`${rowIndex} ${columnIndex}`}>
                                                                                {table.row_options[columnIndex]?.map((option) => <option key={option} value={option}>{option}</option>)}
                                                                            </select>
                                                                        </td>
                                                                    ))}
                                                                </tr>
                                                            ))}</tbody>
                                                        </table>
                                                    </div>
                                                    <button disabled={pendingQuestion?.id !== msg.id} className="button-effects mt-3 rounded-full bg-buttons-dark px-4 py-2 text-sm font-medium text-background-dark disabled:opacity-50">Submit choices</button>
                                                </form>
                                            </div>
                                        );
                                    }
                                    if (msg.type === "download") {
                                        return <a key={msg.id} className="inline-flex rounded-full bg-buttons-dark px-4 py-2 text-sm font-medium text-background-dark transition hover:opacity-80" href={msg.url}>{`Download ${msg.filename ?? "cleaned CSV"}`}</a>;
                                    }
                                    if (msg.type === "table" && msg.data) {
                                        return (
                                            <div key={msg.id} className="max-w-full overflow-x-auto rounded-xl border border-border-dark bg-background-dark p-2">
                                                <table className="w-max min-w-full table-auto border-collapse">
                                                    <thead><tr>{msg.data.columns.map((column) => <th className="whitespace-nowrap border border-border-dark bg-background2-dark px-3 py-2 text-left text-xs font-semibold text-mutedheadings-dark" key={column}>{column}</th>)}</tr></thead>
                                                    <tbody>{msg.data.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((value, columnIndex) => <td className="whitespace-nowrap border border-border-dark px-3 py-2 text-sm text-mutedheadings-dark" key={`${rowIndex}-${columnIndex}`}>{value === null ? "" : String(value)}</td>)}</tr>)}</tbody>
                                                </table>
                                            </div>
                                        );
                                    }
                                    return null;
                                })}
                            </div>
                        </section>
                    ))}
                </div>
            </main>

            <form onSubmit={submitTextAnswer} className="fixed bottom-0 left-0 z-30 flex w-full justify-center bg-background-dark/95 px-3 pb-3 pt-1 backdrop-blur">
                <div className="w-full max-w-264">
                    {answerGuide && <p className="mb-2 px-2 text-xs leading-5 text-placeholder-dark">{answerGuide}{tableChoiceGuide ? <span className="mt-1 block text-mutedheadings-dark">{tableChoiceGuide}</span> : null}</p>}
                    <div className="flex rounded-[28px] border border-border-dark bg-background2-dark px-2 shadow-[0_28px_100px_-48px_rgba(0,0,0,0.9)] sm:rounded-full sm:p-2.5">
                        <textarea
                            value={answerText}
                            onChange={(event) => {
                                setAnswerText(event.target.value);
                                if (answerError) setAnswerError("");
                            }}
                            onKeyDown={onComposerKeyDown}
                            disabled={!pendingQuestion || wsRef.current?.readyState !== WebSocket.OPEN}
                            placeholder={answerPlaceholder}
                            aria-label="Your response to the data cleaning agent"
                            rows={1}
                            className="max-h-36 min-h-11 flex-1 resize-none field-sizing-content rounded-xl bg-transparent px-3 py-2 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark disabled:opacity-50"
                        />
                        <button type="submit" aria-label="Send response" disabled={!answerText.trim() || !pendingQuestion || wsRef.current?.readyState !== WebSocket.OPEN} className={`button-effects flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${(!answerText.trim() || !pendingQuestion || wsRef.current?.readyState !== WebSocket.OPEN) ? 'bg-mutedheadings-dark' : 'bg-buttons-dark'} text-background-dark disabled:opacity-40`}>
                            <IoSend aria-hidden="true" />
                        </button>
                    </div>
                    <div className="mb-2">
                        {answerError && <ErrorMessageDiv message={answerError} textSize={20} />}
                    </div>
                </div>
            </form>
        </div>
    );
};

export default WebSocketComponent;
