"use client";

import { BACKEND_WEBSOCKET } from "@/lib/constants";
import { generateRandomNumber } from "@/lib/idgen";
import LoadingScreen from "@/components/widespread-components/LoadingScreen";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { IoSend } from "react-icons/io5";
import z from "zod";

interface ChatMessage {
    type: "progress" | "question" | "confirmation" | "table" | "table_question" | "download" | "user_response";
    progress?: string;
    prompt?: string;
    options?: { columns: string[]; rows: string[]; row_options: string[][] } | string[] | null;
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
    options?: { columns: string[]; rows: string[]; row_options: string[][] } | string[] | null;
    multivalue?: boolean | null;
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
    options: z.object({ columns: z.array(z.string()), rows: z.array(z.string()), row_options: z.array(z.array(z.string())) }).optional().nullable(),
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
    const [error, setError] = useState("");

    useEffect(() => {
        try {
            const stored = localStorage.getItem("file-path");
            if (!stored) throw new Error("The uploaded file details could not be found. Please upload the file again.");
            const parsed = ValidFileObject.safeParse(JSON.parse(stored));
            if (!parsed.success || parsed.data.file_id !== projectid) {
                throw new Error("The file details are invalid or do not match this project. Please upload the file again.");
            }

            setFilePath(parsed.data.original_name);
            const ws = new WebSocket(`${BACKEND_WEBSOCKET}/websocket`);
            wsRef.current = ws;
            ws.onopen = () => ws.send(JSON.stringify({ type: "start", run_id: generateRandomNumber(8), op: "main", params: parsed.data }));
            ws.onclose = () => setIsStarting(false);
            ws.onerror = () => {
                setError("Could not connect to the data-cleaning server.");
                setIsStarting(false);
            };
            ws.onmessage = (event: MessageEvent<string>) => {
                const raw = JSON.parse(event.data);
                if (raw.type === "done" || raw.type === "cancelled") {
                    setIsStarting(false);
                    return;
                }
                if (raw.type === "error") {
                    setError(raw.message ?? raw.progress ?? "The data-cleaning process failed.");
                    setIsStarting(false);
                    return;
                }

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
                }
            };
            return () => ws.close();
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Could not load this project.");
            setIsStarting(false);
        }
    }, [projectid]);

    const sendAnswer = (question: PendingQuestion, value: unknown, display: string) => {
        if (pendingQuestion?.id !== question.id || wsRef.current?.readyState !== WebSocket.OPEN) return;
        wsRef.current.send(JSON.stringify({ id: question.id, type: "answer", value }));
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
    };

    const submitTextAnswer = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!pendingQuestion || pendingQuestion.type !== "question" || (Array.isArray(pendingQuestion.options) && pendingQuestion.multivalue)) return;
        const answer = answerText.trim();
        if (!answer) return;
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

    return (
        <div className="min-h-screen font-Inter pb-28">
            {isStarting && <LoadingScreen message="Loading dataset and starting agents..." />}
            <aside className="flex bg-primary-headings text-background px-4 py-2 items-center gap-2">
                <Link href="/">
                    <h5 className="hover:bg-mutedheadings/50 tracking-tight px-2 py-1 rounded-md">Data Cleaner</h5>
                </Link>
                <p>/</p>
                <h5>{filePath}</h5>
            </aside>

            <main className="w-full flex justify-center px-3">
                <div className="w-full max-w-5xl">
                    {error && <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-red-700">{error}</p>}
                    {Object.entries(messages).map(([agent, agentMessages]) => (
                        <section className="flex gap-3 my-4" key={agent}>
                            <div className="w-20 shrink-0">
                                <h6 className="whitespace-nowrap bg-background2 rounded-xl px-2 py-2 font-semibold">Agent {agent}</h6>
                            </div>
                            <div className="min-w-0 flex-1 space-y-3 rounded-xl bg-background2 p-3">
                                {agentMessages.map((msg) => {
                                    if (msg.type === "user_response") {
                                        return <div key={msg.id} className="flex justify-end"><div className="max-w-[80%] rounded-2xl bg-primary-headings px-4 py-2 text-background"><span className="block text-xs opacity-70">You</span>{msg.response}</div></div>;
                                    }
                                    if (msg.type === "progress") return <p key={msg.id}>{msg.progress}</p>;
                                    if (msg.type === "question") {
                                        const question: PendingQuestion = { id: msg.id, agent: Number(agent), type: msg.type, prompt: msg.prompt, options: msg.options, multivalue: msg.multivalue };
                                        return (
                                            <div key={msg.id} className="rounded-xl bg-white p-3 shadow-sm">
                                                <p className="mb-2">{msg.prompt}</p>
                                                {Array.isArray(msg.options) && msg.multivalue && (
                                                    <form onSubmit={(event) => submitCheckboxAnswer(event, question)} className="mt-2">
                                                        <div className="mb-2 max-h-64 overflow-y-auto rounded border border-border p-2">
                                                            {msg.options.map((option) => <label key={option} className="flex items-center gap-2 py-1"><input type="checkbox" name="answer" value={option} /><span>{option}</span></label>)}
                                                        </div>
                                                        <button disabled={pendingQuestion?.id !== msg.id} className="button-effects rounded-lg bg-buttons px-3 py-2 text-background disabled:opacity-50" type="submit">Submit selected values</button>
                                                    </form>
                                                )}
                                            </div>
                                        );
                                    }
                                    if (msg.type === "confirmation") {
                                        const question: PendingQuestion = { id: msg.id, agent: Number(agent), type: msg.type, prompt: msg.prompt };
                                        return (
                                            <div key={msg.id} className="rounded-xl bg-white p-3 shadow-sm">
                                                <p className="mb-3">{msg.prompt}</p>
                                                <div className="flex gap-2">
                                                    {["yes", "no"].map((answer) => <button key={answer} type="button" disabled={pendingQuestion?.id !== msg.id} onClick={() => sendAnswer(question, answer, answer)} className="button-effects rounded-lg bg-buttons px-3 py-2 capitalize text-background disabled:opacity-50">{answer}</button>)}
                                                </div>
                                            </div>
                                        );
                                    }
                                    if (msg.type === "table_question") {
                                        const table = msg.options;
                                        if (!table || Array.isArray(table)) return <p key={msg.id}>This question did not include choices.</p>;
                                        const question: PendingQuestion = { id: msg.id, agent: Number(agent), type: msg.type, prompt: msg.prompt, options: table };
                                        return (
                                            <div key={msg.id} className="rounded-xl bg-white p-3 shadow-sm">
                                                <p className="mb-3">{msg.prompt}</p>
                                                <form onSubmit={(event) => submitTableAnswer(event, question, table)}>
                                                    <div className="max-w-full overflow-x-auto">
                                                        <table className="w-max min-w-full table-auto border-collapse">
                                                            <thead><tr>{table.columns.map((column) => <th className="whitespace-nowrap border border-border px-3 py-2 text-left" key={column}>{column}</th>)}</tr></thead>
                                                            <tbody>{table.rows.map((row, rowIndex) => (
                                                                <tr key={rowIndex}>
                                                                    <td className="whitespace-nowrap border border-border px-3 py-2">{row}</td>
                                                                    {table.columns.slice(1).map((_, columnIndex) => (
                                                                        <td className="whitespace-nowrap border border-border px-3 py-2" key={`${rowIndex}-${columnIndex}`}>
                                                                            <select className="min-w-max rounded border border-border p-1" name={`${rowIndex} ${columnIndex}`}>
                                                                                {table.row_options[columnIndex]?.map((option) => <option key={option} value={option}>{option}</option>)}
                                                                            </select>
                                                                        </td>
                                                                    ))}
                                                                </tr>
                                                            ))}</tbody>
                                                        </table>
                                                    </div>
                                                    <button disabled={pendingQuestion?.id !== msg.id} className="button-effects mt-3 rounded-lg bg-buttons px-3 py-2 text-background disabled:opacity-50">Submit choices</button>
                                                </form>
                                            </div>
                                        );
                                    }
                                    if (msg.type === "download") {
                                        return <a key={msg.id} className="inline-flex rounded-lg bg-buttons px-4 py-2 text-background underline" href={msg.url}>{`Download ${msg.filename ?? "cleaned CSV"}`}</a>;
                                    }
                                    if (msg.type === "table" && msg.data) {
                                        return (
                                            <div key={msg.id} className="max-w-full overflow-x-auto rounded-xl bg-white p-2">
                                                <table className="w-max min-w-full table-auto border-collapse">
                                                    <thead><tr>{msg.data.columns.map((column) => <th className="whitespace-nowrap border border-border px-3 py-2 text-left" key={column}>{column}</th>)}</tr></thead>
                                                    <tbody>{msg.data.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((value, columnIndex) => <td className="whitespace-nowrap border border-border px-3 py-2" key={`${rowIndex}-${columnIndex}`}>{value === null ? "" : String(value)}</td>)}</tr>)}</tbody>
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

            <form onSubmit={submitTextAnswer} className="fixed bottom-0 left-0 z-30 flex w-full justify-center border-t border-border bg-background/95 px-3 py-3 backdrop-blur">
                <div className="flex w-full max-w-5xl items-end gap-2 rounded-2xl border border-border bg-white p-2 shadow-lg">
                    <textarea
                        value={answerText}
                        onChange={(event) => setAnswerText(event.target.value)}
                        onKeyDown={onComposerKeyDown}
                        disabled={!pendingQuestion || pendingQuestion.type !== "question" || (Array.isArray(pendingQuestion.options) && pendingQuestion.multivalue === true)}
                        placeholder={pendingQuestion?.type === "question" ? "Type your answer... (Enter to submit, Shift+Enter for a new line)" : "Waiting for a question..."}
                        aria-label="Your response"
                        className="max-h-36 min-h-11 flex-1 resize-y rounded-xl px-3 py-2 outline-none disabled:bg-background2"
                    />
                    <button type="submit" aria-label="Submit response" disabled={!answerText.trim() || !pendingQuestion || pendingQuestion.type !== "question" || (Array.isArray(pendingQuestion.options) && pendingQuestion.multivalue === true)} className="button-effects flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-buttons text-background disabled:opacity-40">
                        <IoSend aria-hidden="true" />
                    </button>
                </div>
            </form>
        </div>
    );
};

export default WebSocketComponent;
