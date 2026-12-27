import React from 'react'

const UploadOption = () => {
  return (
    <div className='flex flex-col items-center gap-3 font-Inter'>
        <button className='h-20 button-effects shadow-sm text-primary-headings tracking-tighter rounded-xl w-100 px-4 py-2' ><h3>Upload From CSV</h3></button>
        <button className='h-20 button-effects shadow-sm text-primary-headings tracking-tighter rounded-xl w-100 px-4 py-2' ><h3>Upload From Kaggle</h3></button>
    </div>
  )
}

export default UploadOption