'use client';

import { useState } from 'react';
import { FiActivity, FiColumns, FiDownload, FiGitMerge } from 'react-icons/fi';
import UploadCSVComponent from './UploadCSVComponent';
import UploadKaggleComponent from './UploadKaggleComponent';
import LoadingScreen from '../widespread-components/LoadingScreen';
import { FaLongArrowAltRight } from "react-icons/fa";
import ErrorMessageDiv from '../widespread-components/ErrorMessageDiv';
const features = [
  { icon: FiColumns, text: 'Inspect columns, values, and missing data' },
  { icon: FiGitMerge, text: 'Review duplicate rows and data changes' },
  { icon: FiActivity, text: 'Get guided help with types, outliers, and gaps' },
  { icon: FiDownload, text: 'Preview and download your cleaned CSV' },
];

const UploadMainComponent = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [validPath, setValidPath] = useState<boolean | null>(null);
  const updateError = (e: string) => {
    setError(e);
  }
  return (
    <div className="w-full">
      {isLoading && <LoadingScreen message="Uploading your dataset and opening its workspace..." />}
      <section aria-label="Start a data cleaning workflow" className="rounded-[28px] border border-border-dark bg-background2-dark p-2 shadow-[0_28px_100px_-48px_rgba(0,0,0,0.9)] sm:rounded-full sm:p-2.5">
        <div className="flex flex-col gap-2 sm:min-h-[62px] sm:flex-row sm:items-center sm:gap-0">
          <div className="flex items-center gap-2 px-1 sm:pl-2">
            <UploadCSVComponent isLoading={isLoading} setIsLoading={setIsLoading} error={error} setError={updateError} />
          </div>
          <span className="hidden h-7 w-px bg-border-dark sm:block" aria-hidden="true" />
          <div className="min-w-0 flex-1 px-2 pb-1 sm:px-3 sm:pb-0">
            <UploadKaggleComponent isLoading={isLoading} error={error} validPath={validPath} setValidPath={(b: boolean) => setValidPath(b)} setError={updateError} setIsLoading={setIsLoading} />
          </div>
        </div>
      </section>
      <div className='ml-10 mt-2'>
        {error && <ErrorMessageDiv message={error} textSize={16} />}
        {validPath && <ErrorMessageDiv message={'Valid Path'} color='#05df72' textSize={16} />}
      </div>


      <ul aria-label="What NoNull agents help with" className="mx-auto mt-9 flex w-full max-w-2xl flex-col gap-1 sm:mt-10">
        {features.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-mutedheadings-dark transition hover:bg-background2-dark sm:py-3">
            <Icon size={17} className="shrink-0 text-placeholder-dark" aria-hidden="true" />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default UploadMainComponent;
