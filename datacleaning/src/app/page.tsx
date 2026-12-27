import type { Metadata } from "next";
import TopBar from "@/components/navbar-components/TopBar";
import UploadMainComponent from "@/components/upload-components/UploadMainComponent";
import Footer from "@/components/widespread-components/Footer";

export const metadata: Metadata = {
  title: { absolute: "NoNull | Your data cleaning workspace" },
  description:
    "Start a guided data cleaning workflow with NoNull. Upload a CSV or load a Kaggle dataset and work with a team of data cleaning agents.",
  alternates: { canonical: "/" },
  openGraph: {
    title: "NoNull | Your data cleaning workspace",
    description:
      "Bring in a CSV or Kaggle dataset and start a guided, agent-powered data cleaning workflow.",
    type: "website",
    siteName: "NoNull",
    url: "/",
    images: [{ url: "/main.png", alt: "NoNull data cleaning workspace" }],
  },
  twitter: {
    card: "summary",
    title: "NoNull | Your data cleaning workspace",
    description: "Start a guided data cleaning workflow with NoNull agents.",
    images: ["/main.png"],
  },
};

export default function Home() {
  return (
    <div className="min-h-screen bg-background-dark font-Inter text-primary-headings-dark">
      <TopBar links={[{ link: "/about", text: "About" }, { link: "/usage", text: "Usage" }]} />
      <main className="px-5 pb-16 pt-20 sm:px-8 sm:pt-18">
        <section className="mx-auto flex w-full max-w-4xl flex-col items-center" aria-labelledby="hero-title">
          {/* <p className="mb-5 text-xs font-medium uppercase tracking-[0.22em] text-placeholder-dark">NoNull / Data cleaning workspace</p> */}
          <h1 id="hero-title" className="text-4xl font-medium leading-tight tracking-[-0.045em] text-center sm:!text-5xl">
            Let's get started?
          </h1>
          <p className="mt-4 max-w-2xl text-center text-sm leading-6 text-para-dark sm:text-base sm:leading-7">
            Bring in a dataset and work through the cleaning process with NoNull data agents.
          </p>
          <div id="get-started" className="mt-9 w-full scroll-mt-8 sm:mt-11">
            <UploadMainComponent />
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
