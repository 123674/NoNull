import { LuLoaderCircle } from "react-icons/lu";

const LoadingScreen = ({ message = "Setting Up Your Agents..." }: { message?: string }) => (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 text-primary-headings backdrop-blur-sm">
        <div className="flex items-center gap-3">
            <LuLoaderCircle className="animate-spin text-2xl" aria-hidden="true" />
            <p role="status">{message}</p>
        </div>
    </div>
);

export default LoadingScreen;
