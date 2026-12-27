import type { Metadata } from "next";
import Link from "next/link";
import TopBar from "@/components/navbar-components/TopBar";
import Footer from "@/components/widespread-components/Footer";
import { FiArrowUpRight, FiCheckCircle, FiFileText, FiGitBranch, FiLayers, FiUpload } from "react-icons/fi";

export const metadata: Metadata = {
  title: { absolute: "NoNull Usage Guide | How to clean a dataset" },
  description: "Learn how to upload a CSV or Kaggle dataset, answer NoNull agent questions, set derived columns and bounds, fill missing values, and download the cleaned data.",
  alternates: { canonical: "/usage" },
  openGraph: {
    title: "NoNull Usage Guide",
    description: "A practical guide to preparing and cleaning datasets with NoNull.",
    type: "article",
    siteName: "NoNull",
    url: "/usage",
  },
};

const workflow = [
  {
    number: "01",
    icon: FiUpload,
    title: "Add a dataset",
    body: "Choose Upload CSV to select a .csv file from your device, or paste a Kaggle path in username/dataset/file.csv format. NoNull accepts CSV uploads up to 5 MB.",
  },
  {
    number: "02",
    icon: FiFileText,
    title: "Review the structure and types",
    body: "The first agent previews the data and asks which columns are categorical, numeric, discrete, or non-categorical. You can leave a type unchanged, convert it, or remove a column. When converting to a number, add ordered rules such as plan == premium => 2. A rule can use any dataset attribute, and null as its default creates a missing value. Values with units may also ask for a scale factor.",
  },
  {
    number: "03",
    icon: FiGitBranch,
    title: "Create derived columns and set ranges",
    body: "Agent 3 lets you add expressions such as total = price * quantity or is_adult = age >= 18. Expressions run top to bottom, so later expressions can use earlier derived columns. Division by zero becomes null. Next, review each numeric column's current minimum and maximum, adjust its allowed lower and upper bounds, and rows outside any bound are removed.",
  },
  {
    number: "04",
    icon: FiLayers,
    title: "Review correlations and outliers",
    body: "Agent 4 highlights highly correlated numeric columns and IQR outlier rows. It asks before removing data, then offers a final column review.",
  },
  {
    number: "05",
    icon: FiCheckCircle,
    title: "Fill missing values and export",
    body: "Before filling, Agent 5 lists every column that still contains nulls. For each column, you can choose other columns to group by. Numeric values use the group median; categorical values use the most common value in that group. If nulls remain, you can provide a fallback or skip. The final workspace provides a cleaned CSV and a summary report.",
  },
];

export default function UsagePage() {
  return (
    <div className="min-h-screen bg-background-dark font-Inter text-primary-headings-dark">
      <TopBar links={[{ link: "/", text: "Home" }, { link: "/about", text: "About" }]} />
      <main className="mx-auto max-w-5xl px-5 pb-20 pt-14 sm:px-10 sm:pt-20">
        <div className="max-w-3xl">
          <p className="mb-4 text-xs font-medium uppercase tracking-[0.2em] text-placeholder-dark">NoNull guide / Usage</p>
          <h1 className="!text-4xl !font-medium !leading-tight tracking-[-0.045em] sm:!text-5xl">A straightforward guide to cleaning your data</h1>
          <p className="mt-5 text-base leading-7 text-para-dark">Bring a CSV or Kaggle dataset, follow the agents' prompts, and review the choices that shape your cleaned file.</p>
          <Link href="/#get-started" className="mt-7 inline-flex items-center gap-2 rounded-full bg-buttons-dark px-5 py-3 text-sm font-medium text-background-dark transition hover:opacity-80">Start with a dataset <FiArrowUpRight aria-hidden="true" /></Link>
        </div>

        <section className="mt-14 space-y-3" aria-label="How NoNull works">
          {workflow.map(({ number, icon: Icon, title, body }) => (
            <article key={number} className="grid gap-4 rounded-2xl border border-border-dark bg-background2-dark p-5 sm:grid-cols-[3.5rem_1fr] sm:gap-5 sm:p-6">
              <div className="flex items-center gap-3 sm:block">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-background-dark text-mutedheadings-dark"><Icon size={18} aria-hidden="true" /></span>
                <span className="text-xs font-medium tracking-[0.14em] text-placeholder-dark sm:mt-3 sm:block">{number}</span>
              </div>
              <div>
                <h2 className="!text-lg !font-semibold tracking-tight sm:!text-xl">{title}</h2>
                <p className="mt-2 text-sm leading-6 text-para-dark">{body}</p>
              </div>
            </article>
          ))}
        </section>

        <section className="mt-12 rounded-2xl border border-border-dark px-5 py-6 sm:px-6" aria-labelledby="answering-title">
          <h2 id="answering-title" className="!text-xl !font-semibold tracking-tight">Answer the way that works for you</h2>
          <p className="mt-2 text-sm leading-6 text-para-dark">Use the table controls or type into the workspace composer. Confirmation prompts accept yes/no or true/false. Multi-select prompts accept comma-separated choices, and table prompts show the expected row format. Press Enter to send; use Shift+Enter for a new line.</p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
