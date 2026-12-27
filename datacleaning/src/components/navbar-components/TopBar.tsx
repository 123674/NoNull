import Image from "next/image";
import Link from "next/link";
import { LOGO_LIGHT } from "@/lib/constants";

const TopBar = ({links} : {links : { link : string, text : string }[]}): React.JSX.Element => (
  <header className="w-full border-b border-border-dark bg-background-dark">
    <nav aria-label="Main navigation" className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-5 sm:px-10">
      <Link href="/" aria-label="NoNull home" className="flex items-center gap-2.5 text-primary-headings-dark">
        <Image width={32} height={32} src={LOGO_LIGHT} alt="" priority className="rounded-lg object-cover" />
        <span className="text-lg font-semibold tracking-[-0.04em]">NoNull</span>
      </Link>
      <div className="flex items-center gap-5 sm:gap-8">
        {links.map((item) => <Link key={item.link} href={item.link} className="text-sm text-mutedheadings-dark transition hover:text-primary-headings-dark">{item.text}</Link>)}
      </div>
    </nav>
  </header>
);

export default TopBar;
