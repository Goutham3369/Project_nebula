'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowLeft, ArrowRight, RotateCw, Snowflake, Link as LinkIcon } from 'lucide-react';

interface BrowserWindowProps {
    id: string;
    url: string;
    x: number;
    y: number;
    angle?: number;
    width: number;
    height: number;
    scale?: number;
    zoom?: number;
    frozen?: boolean;
    pinned?: boolean;
    zIndex?: number;
    onClose: (id: string) => void;
    onDragStart: (id: string, e: React.MouseEvent) => void;
    onResize?: (id: string, width: number, height: number) => void;
    onInteraction?: (id: string) => void;
    onToggleFreeze?: (id: string) => void;
    onClick?: (e: React.MouseEvent) => void;
    onLinkStart?: (id: string, e: React.MouseEvent) => void;
    onResetScale?: (id: string) => void;
    onRevertScale?: (id: string) => void;
    canRevert?: boolean;
    previousScale?: number;
    isDragging: boolean;
    style?: React.CSSProperties;
}

const BrowserWindow = ({ id, url, x, y, angle = 0, width, height, scale = 1, zoom = 1, frozen = false, pinned = false, zIndex = 0, onClose, onDragStart, onResize, onInteraction, onToggleFreeze, onClick, onLinkStart, onResetScale, onRevertScale, canRevert = false, previousScale, isDragging, style }: BrowserWindowProps) => {
    const [isMaximized, setIsMaximized] = useState(false);
    const [currentUrl, setCurrentUrl] = useState(url);
    const [inputUrl, setInputUrl] = useState(url);
    const [iframeKey, setIframeKey] = useState(0);
    const [allowIframeInteraction, setAllowIframeInteraction] = useState(false);
    const [contextMenu, setContextMenu] = useState<{ x: number, y: number } | null>(null);
    const [mounted, setMounted] = useState(false);
    const iframeRef = useRef<HTMLIFrameElement>(null);

    const proxyUrl = `/proxy?url=${encodeURIComponent(currentUrl)}`;

    useEffect(() => {
        setMounted(true);
    }, []);

    // Close context menu on global click
    useEffect(() => {
        const handleClick = () => setContextMenu(null);
        window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, []);

    const handleContextMenu = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY });
    };

    const toggleMaximize = () => {
        setIsMaximized(!isMaximized);
    };

    const handleNavigate = (e: React.FormEvent) => {
        e.preventDefault();
        let targetUrl = inputUrl;
        if (!targetUrl.startsWith('http')) targetUrl = 'https://' + targetUrl;
        setCurrentUrl(targetUrl);
    };

    const handleRefresh = () => {
        setIframeKey(prev => prev + 1);
    };

    const handleBack = () => {
        try {
            iframeRef.current?.contentWindow?.history.back();
        } catch (e) {
            console.error("Back navigation failed", e);
        }
    };

    const handleForward = () => {
        try {
            iframeRef.current?.contentWindow?.history.forward();
        } catch (e) {
            console.error("Forward navigation failed", e);
        }
    };

    // Interaction Tracking
    const handleInteraction = () => {
        if (onInteraction) {
            onInteraction(id);
        }
    };

    const handleResizeStart = (e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        handleInteraction();

        const startX = e.clientX;
        const startY = e.clientY;
        const startWidth = width;
        const startHeight = height;

        const handleMouseMove = (moveEvent: MouseEvent) => {
            if (onResize) {
                const deltaX = moveEvent.clientX - startX;
                const deltaY = moveEvent.clientY - startY;

                const newWidth = Math.max(200 * scale, startWidth + deltaX * scale);
                const newHeight = Math.max(150 * scale, startHeight + deltaY * scale);

                onResize(id, newWidth, newHeight);
            }
        };

        const handleMouseUp = () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
    };

    const containerStyle = isMaximized ? {
        position: 'fixed' as const,
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 1000,
        transform: 'none',
    } : {
        width,
        height,
        transform: `translate(${x - width / 2}px, ${y - height / 2}px) rotate(${angle || 0}rad)`,
        zIndex: zIndex || 0,
        ...style,
    };

    // Extract domain for placeholder
    const getDomain = (url: string) => {
        try {
            return new URL(url).hostname;
        } catch {
            return url;
        }
    };

    // Adaptive Header Logic
    // Target screen height for header = 40px
    // Formula: height = 40 / (scale * zoom)
    const headerHeight = 40 / (scale * zoom);
    const headerScale = 1 / (scale * zoom);

    return (
        <>
            <div
                className={`absolute bg-gray-800 rounded-lg shadow-2xl overflow-hidden flex flex-col border border-gray-700 transition-all duration-300 ${isMaximized ? 'rounded-none border-none' : ''}`}
                style={containerStyle}
                onMouseEnter={() => {
                    setAllowIframeInteraction(false);
                    handleInteraction();
                }}
                onMouseMove={handleInteraction}
                onClick={(e) => {
                    handleInteraction();
                    if (onClick) onClick(e);
                }}
                onContextMenu={handleContextMenu}
            >
                {/* Content Wrapper for Smart Scaling */}
                <div
                    style={{
                        width: `${100 / scale}%`,
                        height: `${100 / scale}%`,
                        transform: `scale(${scale})`,
                        transformOrigin: 'top left',
                        display: 'flex',
                        flexDirection: 'column',
                        position: 'absolute',
                        top: 0,
                        left: 0
                    }}
                    className="h-full"
                >
                    <div
                        className="bg-gray-900 border-b border-gray-700 flex items-center justify-between px-2 cursor-grab active:cursor-grabbing window-header select-none shrink-0"
                        style={{
                            height: headerHeight,
                            minHeight: headerHeight // Force height
                        }}
                        onDoubleClick={toggleMaximize}
                        onMouseDown={(e) => {
                            e.stopPropagation();
                            onDragStart(id, e);
                            handleInteraction();
                        }}
                    >
                        {/* Inner Content Scaled to be Constant Screen Size */}
                        <div
                            className="flex items-center justify-between w-full h-10"
                            style={{
                                transform: `scale(${headerScale})`,
                                transformOrigin: 'left center',
                                width: `${100 / headerScale}%`
                            }}
                        >
                            <div className="flex items-center gap-2 w-16">
                                <button onClick={(e) => { e.stopPropagation(); onClose(id); }} className="w-3 h-3 rounded-full bg-red-500 hover:bg-red-600" />
                                <button onClick={(e) => { e.stopPropagation(); toggleMaximize(); }} className="w-3 h-3 rounded-full bg-yellow-500 hover:bg-yellow-600" />
                                <button className="w-3 h-3 rounded-full bg-green-500 hover:bg-green-600" />
                            </div>

                            <div className="flex-1 flex items-center gap-2 px-4">
                                <button
                                    onMouseDown={(e) => {
                                        e.stopPropagation();
                                        if (onLinkStart) onLinkStart(id, e);
                                    }}
                                    className="text-gray-400 hover:text-blue-400 cursor-crosshair"
                                    title="Drag to link"
                                >
                                    <LinkIcon size={14} />
                                </button>
                                <div className="w-px h-4 bg-gray-700 mx-2" />

                                <button onClick={handleBack} className="text-gray-400 hover:text-white"><ArrowLeft size={14} /></button>
                                <button onClick={handleForward} className="text-gray-400 hover:text-white"><ArrowRight size={14} /></button>
                                <button onClick={handleRefresh} className="text-gray-400 hover:text-white"><RotateCw size={14} /></button>

                                <form onSubmit={handleNavigate} className="flex-1">
                                    <input
                                        type="text"
                                        value={inputUrl}
                                        onChange={(e) => setInputUrl(e.target.value)}
                                        className="w-full bg-gray-800 text-gray-300 text-xs px-3 py-1 rounded-full border border-gray-600 focus:outline-none focus:border-blue-500"
                                    />
                                </form>
                            </div>

                            <div className="w-4" />
                        </div>
                    </div>

                    <div className="flex-1 relative bg-white w-full h-full">
                        {frozen ? (
                            <div
                                className="w-full h-full flex flex-col items-center justify-center cursor-pointer backdrop-blur-md bg-gray-900/10 relative overflow-hidden group"
                                onClick={() => onToggleFreeze && onToggleFreeze(id)}
                            >
                                {/* Frosted Glass Effect */}
                                <div className="absolute inset-0 bg-white/40 backdrop-blur-xl" />

                                <div className="relative z-10 flex flex-col items-center gap-4 p-6 rounded-2xl bg-white/20 border border-white/30 shadow-lg transition-transform group-hover:scale-105">
                                    <div className="w-16 h-16 rounded-full bg-blue-500/20 flex items-center justify-center text-blue-600">
                                        <Snowflake size={32} />
                                    </div>
                                    <div className="text-center">
                                        <h3 className="text-lg font-medium text-gray-800">{getDomain(currentUrl)}</h3>
                                        <p className="text-sm text-gray-600">Frozen due to inactivity</p>
                                    </div>
                                    <button className="px-4 py-2 rounded-full bg-blue-500 text-white text-sm font-medium shadow-md hover:bg-blue-600 transition-colors">
                                        Click to Wake
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <iframe
                                ref={iframeRef}
                                key={iframeKey}
                                src={proxyUrl}
                                className="w-full h-full border-none"
                                style={{
                                    pointerEvents: (isDragging || !allowIframeInteraction) ? 'none' : 'auto'
                                }}
                                title={`Window ${id}`}
                                sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
                            />
                        )}
                    </div>
                </div>

                {!isMaximized && (
                    <div
                        className="absolute bottom-0 right-0 w-6 h-6 cursor-se-resize z-50 flex items-center justify-center group"
                        onMouseDown={handleResizeStart}
                    >
                        <div className="w-2 h-2 bg-gray-500 rounded-sm group-hover:bg-blue-500 transition-colors" />
                    </div>
                )}
            </div>

            {/* Context Menu */}
            {mounted && contextMenu && createPortal(
                <div
                    className="fixed bg-gray-800 border border-gray-700 rounded-lg shadow-xl py-1 z-[9999] min-w-[160px]"
                    style={{ top: contextMenu.y, left: contextMenu.x }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <button
                        className="w-full px-4 py-2 text-left text-sm text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
                        onClick={() => {
                            if (onResetScale) onResetScale(id);
                            setContextMenu(null);
                        }}
                    >
                        Reset to View
                    </button>
                    <button
                        className={`w-full px-4 py-2 text-left text-sm transition-colors ${canRevert
                            ? 'text-gray-300 hover:bg-gray-700 hover:text-white'
                            : 'text-gray-600 cursor-not-allowed'
                            }`}
                        onClick={() => {
                            if (canRevert && onRevertScale) onRevertScale(id);
                            setContextMenu(null);
                        }}
                        disabled={!canRevert}
                    >
                        Revert Size
                    </button>
                    <div className="h-px bg-gray-700 my-1" />
                    <button
                        className="w-full px-4 py-2 text-left text-sm text-red-400 hover:bg-gray-700 hover:text-red-300 transition-colors"
                        onClick={() => {
                            onClose(id);
                            setContextMenu(null);
                        }}
                    >
                        Close Window
                    </button>
                </div>,
                document.body
            )}
        </>
    );
};

export default BrowserWindow;
