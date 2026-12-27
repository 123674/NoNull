import type { Metadata } from "next";
import Link from "next/link";
import TopBar from "@/components/navbar-components/TopBar";
import { FiArrowUpRight, FiCheck, FiLayers } from "react-icons/fi";
import { ACCENT_COLORS_NULLBEAM, EFFORT, EXPORT, UPLOADCSV, UPLOADKAGGLELINK } from "@/lib/constants";
import Image from "next/image";
import Footer from "@/components/widespread-components/Footer";

export const metadata: Metadata = {
  title: { absolute: "About NoNull | Part of NullBeam" },
  description:
    "Learn about NoNull, the NullBeam data cleaning workspace where a team of agents helps you inspect and prepare CSV datasets.",
  alternates: { canonical: "/about" },
  openGraph: {
    title: "About NoNull | Part of NullBeam",
    description:
      "NoNull is NullBeam's guided workspace for cleaning and preparing datasets with data agents.",
    type: "website",
    url: "/about",
    siteName: "NoNull",
  },
};

// const capabilities = [
//   "Inspect a dataset and review its structure",
//   "Identify duplicates, missing values, and outliers",
//   "Review agent questions and choose how data should be handled",
//   "Preview the results and download a cleaned CSV",
// ];

const capabilities = [
  {
    tag: "Import",
    heading: "Import from Kaggle or Upload",
    body: [
      {
        image: UPLOADCSV,
        alt: "Upload CSV image",
        content: "Directly upload the csv files from your device for cleaning"
      },
      {
        image: UPLOADKAGGLELINK,
        alt: "Upload by Kaggle image",
        content: "You can also use Kaggle's csv file path including the file name and extension as the path for a direct dataset fetch"
      }
    ]
  },
  {
    tag: "Effort",
    heading: "Make your effort effortless",
    body: [
      {
        image: EFFORT,
        alt: "User Effort image",
        content: "Dont get lost trying to find anomilies, incorrect datatype, missing values, etc. Let NoNull's agent pipeline cleans the data in a strucutred format reducing manual effort"
      }
    ]
  },
  {
    tag: "Export",
    heading: "Export back to your device with a report",
    body: [
      {
        image: EXPORT,
        alt: "Export image",
        content: "Download your dataset back after it's cleaned along with a report for what changes occured on your dataset in the end"
      }
    ]
  }
]

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-background-dark font-Inter text-primary-headings-dark">
      <TopBar links={[{ link: "/", text: "Home" }, { link: "/usage", text: "Usage" }]} />
      <main className="mx-auto max-w-5xl  flex flex-col items-center px-5 pb-24 pt-16 sm:px-10 sm:pt-24">
        <div className="max-w-190">
          <div className="">
            <h1 className="font-Inter text-center leading-tight tracking-[-0.045em] ">
              A smarter broom to clean your dataset into shape
            </h1>
            <p className="mt-6 mx-6 text-center text-base leading-7 text-para-dark">
              NoNull from NullBeam is a web application that turns dataset cleaning into a guided workspace. Upload a CSV or load one from Kaggle, then follow along as a team of agents inspects the data, asks for input when a decision is needed, and prepares a cleaned file.
            </p>
            <div className="flex justify-center w-full">
              <Link href="/#get-started" className="mt-10 inline-flex items-center gap-2 rounded-full bg-buttons-dark px-5 py-3 text-sm font-medium text-background-dark transition hover:opacity-80">
                Start with a dataset
              </Link>
            </div>
          </div>
          {
            capabilities.map((cap, capIndex) => (
              <section key={cap.tag} className="min-h-screen flex flex-col items-center py-16 justify-center ">
                <div className="w-fit rounded-full text-primary-headings font-semibold px-6 py-2" style={{ backgroundColor: ACCENT_COLORS_NULLBEAM[capIndex % capabilities.length] }} >{cap.tag}</div>
                <div><h1 className="font-Inter text-center leading-tight tracking-[-0.045em] mt-8">{cap.heading}</h1></div>
                <div className="flex">
                  {cap.body.map((ele, eleIndex) => (
                    <div key={ele.alt} className="w-full p-4" >
                      <div className=" rounded-xl bg-background2-dark p-4"> 
                        <Image
                          src={ele.image}
                          width={200}
                          height={200}
                          alt={ele.alt}
                          className="w-full h-full"
                        />
                      </div>
                      <h5 className={`text-center mt-8 ${(cap.body.length % 2 || eleIndex-1 !== cap.body.length) ? 'mx-4' : 'mx-8'}`}>{ele.content}.</h5>
                    </div>
                  ))}
                </div>
              </section>
            ))
          }
        </div>
      </main>
      <Footer />
    </div>
  );
}
