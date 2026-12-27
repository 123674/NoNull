"use client";
import { type FormEvent, useState } from 'react'
import { useRouter } from "next/navigation";
import { z } from 'zod';
import ErrorMessageDiv from '../widespread-components/ErrorMessageDiv';
import { IoSend } from 'react-icons/io5';
const UploadKaggleComponent = ({ isLoading, setIsLoading, error, setError, validPath, setValidPath }: { isLoading: boolean, error: string, setError: (e: string) => void, validPath: boolean | null, setValidPath: (b: boolean) => void, setIsLoading: (state: boolean) => void }) => {
    const router = useRouter();


    const onPathUpload = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setError("");
        let startedLoading = false;
        let navigating = false;
        try {
            const filepath: string | null = z.string().parse(formData.get("path"));
            if (!filepath.endsWith(".csv")) {
                setError("The file path must end with filename and .csv");
                setValidPath(false);
                return;
            }
            if (!/^[A-Za-z0-9][A-Za-z0-9-/]+[A-Za-z0-9]\.csv$/.test(filepath)) {
                setError("The file path with filename is not valid");
                setValidPath(false);
                return;
            }
            setIsLoading(true);
            startedLoading = true;
            const res = await fetch(`/api/uploads/kaggle`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ path: filepath })
            });

            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(body.detail ?? body.details ?? "Something went wrong! Try again later...");
                return;
            }
            setError("");
            localStorage.setItem("file-path", JSON.stringify(body));
            navigating = true;
            router.push(`/project/${body.file_id}`);
        } catch (e) {
            setError("Something went wrong! Try again later...");
        } finally {
            if (startedLoading && !navigating) setIsLoading(false);
        }

    }
    return (
        <form onSubmit={onPathUpload}>
            <div className='font-Inter'>
                <div className='flex flex-col gap-2 sm:flex-row'>
                    <input
                        id="path"
                        name="path"
                        aria-label="Kaggle CSV dataset path"
                        className={`min-w-0 flex-1 rounded-full border border-transparent bg-transparent px-3 py-3 text-sm text-primary-headings-dark outline-none placeholder:text-placeholder-dark focus:border-border-dark ${error ? '!border-red-400' : ''} ${validPath ? '!border-emerald-500' : ''}`}
                        placeholder='Or paste a Kaggle CSV path...'
                        onChange={(e) => {
                            if (!e.target.value.endsWith(".csv")) {
                                setError("The file path must end with filename and .csv");
                                setValidPath(false);
                                return;
                            }
                            if (!/^[A-Za-z0-9][A-Za-z0-9-/]+[A-Za-z0-9]\.csv$/.test(e.target.value)) {
                                setError("The file path with filename is not valid");
                                setValidPath(false);
                                return;
                            }
                            setError("");
                            setValidPath(true);
                        }}
                    />
                    <button type="submit" aria-label="Send response" disabled={isLoading} className={`button-effects ${isLoading ? 'bg-mutedheadings-dark' : 'bg-buttons-dark'} flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-background-dark disabled:opacity-40`}>
                        <IoSend aria-hidden="true" />
                    </button>
                    {/* <button disabled={isLoading} type='submit' className='button-effects w-full rounded-full bg-buttons-dark px-5 py-3 text-sm font-medium text-background-dark disabled:opacity-50 sm:w-auto'>
                        <span>{isLoading ? "Loading..." : "Load"}</span>
                    </button> */}
                </div>
            </div>
        </form>
    )
}

export default UploadKaggleComponent
