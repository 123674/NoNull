import WebSocketComponent from '@/components/websockets-components/WebSocketComponent';
import LoadingScreen from '@/components/widespread-components/LoadingScreen';
import React, { Suspense } from 'react'

const page = async ({ params }: { params: Promise<{ projectid: string }> }) => {
    return (
        <Suspense fallback={<LoadingScreen />}>
            <ResolveParamsComponent params={params} />
        </Suspense>
    );
    
}

const ResolveParamsComponent = async ({ params }: { params: Promise<{ projectid: string }> }) => {
    const {projectid} =  await params;
    console.log(projectid);
    return (

        <WebSocketComponent projectid={projectid} />
    )
}


export default page
