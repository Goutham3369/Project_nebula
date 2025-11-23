'use client';

import { useState } from 'react';
import PhysicsCanvas from '@/components/PhysicsCanvas';
import Toolbar from '@/components/Toolbar';

export default function Home() {
  const [activeTool, setActiveTool] = useState<'drag' | 'browser'>('drag');
  const [targetUrl, setTargetUrl] = useState('https://example.com');

  return (
    <main className="relative w-full h-screen bg-gray-900 overflow-hidden">
      <PhysicsCanvas activeTool={activeTool} targetUrl={targetUrl} />

      <div className="absolute top-4 left-4 z-10 pointer-events-none">
        <h1 className="text-4xl font-black text-white tracking-tighter opacity-20">NEBULA</h1>
        <p className="text-xs text-gray-500 font-mono">SPATIAL BROWSER PROTOCOL</p>
      </div>

      <Toolbar
        activeTool={activeTool}
        setActiveTool={setActiveTool}
        targetUrl={targetUrl}
        setTargetUrl={setTargetUrl}
      />
    </main>
  );
}
