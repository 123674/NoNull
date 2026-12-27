import { LuLoaderCircle } from "react-icons/lu";

const LoadingScreen = ({ message = "Setting Up Your Agents..." }: { message?: string }) => (
    <div role="status" className="flex w-full items-center justify-center gap-2.5 py-5 text-sm text-mutedheadings-dark">
        <LuLoaderCircle className="animate-spin text-base text-placeholder-dark" aria-hidden="true" />
        <span>{message}</span>
    </div>
);

export default LoadingScreen;
