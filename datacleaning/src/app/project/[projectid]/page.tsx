import WebSocketComponent from '@/components/websockets-components/WebSocketComponent';
import ProjectLoading from '@/components/websockets-components/ProjectLoading';
import React, { Suspense } from 'react'
import type { Metadata } from 'next';

export async function generateMetadata({ params }: { params: Promise<{ projectid: string }> }): Promise<Metadata> {
    const { projectid } = await params;
    return {
        title: `Dataset workspace ${projectid}`,
        description: 'Your NoNull dataset workspace.',
        robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
    };
}

const page = async ({ params }: { params: Promise<{ projectid: string }> }) => {
    return (
        <Suspense fallback={<ProjectLoading />}>
            <ResolveParamsComponent params={params} />
        </Suspense>
    );
    
}

const ResolveParamsComponent = async ({ params }: { params: Promise<{ projectid: string }> }) => {
    const {projectid} =  await params;
    return (

        <WebSocketComponent projectid={projectid} />
    )
}


export default page
