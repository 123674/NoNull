"use client";
import { useState } from 'react'
import UploadCSVComponent from './UploadCSVComponent'
import UploadKaggleComponent from './UploadKaggleComponent'
import LoadingScreen from '../widespread-components/LoadingScreen';
const UploadMainComponent = () => {
    const [isLoading, setIsLoading] = useState<boolean>(false);
    return (
        <>
            {isLoading && <LoadingScreen message="Loading your dataset..." />}
            <main className="w-140 mt-10">
                <UploadCSVComponent isLoading={isLoading} setIsLoading={(st: boolean) => setIsLoading(st)} />
                <div className="flex items-center gap-2 my-4">
                    <div className="w-full h-0.5 bg-border" />
                    <p className=" text-para">OR</p>
                    <div className="w-full h-0.5 bg-border" />
                </div>
                <UploadKaggleComponent isLoading={isLoading} setIsLoading={(st: boolean) => setIsLoading(st)} />
            </main>
        </>
    )
}

export default UploadMainComponent
