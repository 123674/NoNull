'use client';

import { type ChangeEvent, useState } from "react";
import { FiUpload } from "react-icons/fi";
import { useRouter } from "next/navigation";
import ErrorMessageDiv from "../widespread-components/ErrorMessageDiv";

const UploadCSVComponent = ({ isLoading, setIsLoading,error,setError }: { isLoading: boolean, error : string, setError : (e : string) => void , setIsLoading: (state: boolean) => void }) => {
    const router = useRouter();
    const onFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.name.toLowerCase().endsWith(".csv")) {
            e.target.value = "";
            setError("Only .csv files allowed");
            return;
        }
        setError("");
        setIsLoading(true);
        const formData = new FormData();
        formData.append("file", file);
        let navigating = false;
        try {
            const res = await fetch(`/api/uploads/csv`, {
                method: "POST",
                body: formData
            });

            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(body.detail ?? body.details ?? "Upload Failed");
                return;
            }
            localStorage.setItem("file-path", JSON.stringify(body));
            navigating = true;
            router.push(`/project/${body.file_id}`);
        } catch (e) {
            setError("Upload Failed");
        } finally {
            if (!navigating) {
                e.target.value = "";
                setIsLoading(false);
            }
        }

    }
    return (
        <>
            <label htmlFor="uploadImage" className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-mutedheadings-dark transition hover:bg-background-dark hover:text-primary-headings-dark focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-mutedheadings-dark sm:px-4 ${isLoading ? 'pointer-events-none opacity-60' : ''}`}>
                    <FiUpload aria-hidden="true" />
                    <span className="whitespace-nowrap">{isLoading ? 'Uploading...' : 'Upload CSV'}</span>
            </label>
            <input
                type='file'
                id="uploadImage"
                className='sr-only'
                multiple={false}
                onChange={onFileUpload}
                accept=".csv,text/csv"
                disabled={isLoading}
            />

        </>
    )
}

export default UploadCSVComponent
