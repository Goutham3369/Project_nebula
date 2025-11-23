'use client';

import { MousePointer2, Globe, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

type Tool = 'drag' | 'browser';

interface ToolbarProps {
    activeTool?: Tool;
    setActiveTool?: (tool: Tool) => void;
    targetUrl?: string;
    setTargetUrl?: (url: string) => void;
    onSpawn?: (url: string) => void;
}

const Toolbar = ({ activeTool, setActiveTool, targetUrl, setTargetUrl, onSpawn }: ToolbarProps) => {
    const [inputUrl, setInputUrl] = useState('https://example.com');

    const handleUrlSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (setTargetUrl) setTargetUrl(inputUrl);
        if (setActiveTool) setActiveTool('browser');

        if (onSpawn) {
            onSpawn(inputUrl);
        } else {
            // Immediate spawn request
            window.dispatchEvent(new CustomEvent('spawn-window-request', {
                detail: { url: inputUrl }
            }));
        }
    };

    const handleResetView = () => {
        window.dispatchEvent(new CustomEvent('reset-view'));
    };

    const handleResetCanvas = () => {
        if (confirm('Are you sure you want to clear the entire canvas? This cannot be undone.')) {
            window.dispatchEvent(new CustomEvent('reset-canvas'));
        }
    };

    return (
        <div
            className="fixed top-4 left-1/2 transform -translate-x-1/2 bg-gray-800/90 backdrop-blur-md p-2 rounded-2xl shadow-2xl flex gap-4 border border-gray-700 items-center z-50"
            onWheel={(e) => e.stopPropagation()} // Prevent zooming when scrolling over toolbar
        >
            <button
                onClick={() => setActiveTool && setActiveTool('drag')}
                className={`p-3 rounded-xl transition-all flex flex-col items-center gap-1 ${activeTool === 'drag'
                    ? 'bg-blue-600 text-white shadow-lg'
                    : 'hover:bg-gray-700 text-gray-400'
                    }`}
                title="Drag Mode"
            >
                <MousePointer2 size={20} />
                <span className="text-[10px] font-medium">Hand</span>
            </button>

            <button
                onClick={handleResetView}
                className="p-3 rounded-xl transition-all flex flex-col items-center gap-1 hover:bg-gray-700 text-gray-400"
                title="Reset View"
            >
                <div className="w-5 h-5 border-2 border-current rounded-full flex items-center justify-center">
                    <div className="w-1 h-1 bg-current rounded-full" />
                </div>
                <span className="text-[10px] font-medium">Reset</span>
            </button>

            <button
                onClick={handleResetCanvas}
                className="p-3 rounded-xl transition-all flex flex-col items-center gap-1 hover:bg-red-900/50 text-red-400 hover:text-red-300"
                title="Clear Canvas"
            >
                <Trash2 size={20} />
                <span className="text-[10px] font-medium">Clear</span>
            </button>

            <div className="w-px bg-gray-600 h-10" />

            <form onSubmit={handleUrlSubmit} className="flex items-center gap-2 bg-gray-900/50 p-1 rounded-xl border border-gray-700">
                <Globe size={16} className="text-gray-400 ml-2" />
                <input
                    type="text"
                    value={inputUrl}
                    onChange={(e) => setInputUrl(e.target.value)}
                    className="bg-transparent border-none text-white text-sm focus:ring-0 w-48 placeholder-gray-600"
                    placeholder="Enter URL..."
                />
                <button
                    type="submit"
                    className={`p-2 rounded-lg transition-all ${activeTool === 'browser'
                        ? 'bg-green-600 text-white'
                        : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
                        }`}
                >
                    <Plus size={16} />
                </button>
            </form>
        </div>
    );
};

export default Toolbar;
