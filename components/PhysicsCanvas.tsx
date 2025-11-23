'use client';

import { useEffect, useRef, useState } from 'react';
import Matter from 'matter-js';
import { io, Socket } from 'socket.io-client';
import BrowserWindow from './BrowserWindow';
import Toolbar from './Toolbar';

interface PhysicsCanvasProps {
    activeTool: 'drag' | 'browser';
    targetUrl?: string;
}

interface WindowState {
    id: string;
    url: string;
    x: number;
    y: number;
    angle: number;
    width: number;
    height: number;
    scale: number;
    frozen: boolean;
    pinned: boolean;
    lastInteractionTime: number;
    previousScale?: number;
}

interface Connection {
    id: string;
    from: string;
    to: string;
}

const PhysicsCanvas = ({ activeTool, targetUrl }: PhysicsCanvasProps) => {
    const sceneRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<Matter.Engine | null>(null);
    const runnerRef = useRef<Matter.Runner | null>(null);
    const socketRef = useRef<Socket | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    const draggedBodyRef = useRef<Matter.Body | null>(null);
    const lastMousePos = useRef<{ x: number, y: number } | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    // Persistence Logic
    // Lazy load state to avoid reading localStorage on every render
    const [initialState] = useState(() => {
        try {
            const saved = localStorage.getItem('nebula-state');
            if (saved) {
                const parsed = JSON.parse(saved);
                console.log("Loaded State:", parsed);
                return parsed;
            }
        } catch (e) {
            console.error("Failed to load state", e);
        }
        return null;
    });

    const [windows, setWindows] = useState<WindowState[]>(initialState?.windows || []);
    const bodiesMap = useRef<Map<string, Matter.Body>>(new Map());

    // Z-index stack
    const [windowZIndexes, setWindowZIndexes] = useState<Map<string, number>>(new Map());
    const zIndexCounter = useRef(10);

    // Connections State
    const [connections, setConnections] = useState<Connection[]>(initialState?.connections || []);
    const [linkingState, setLinkingState] = useState<{ isLinking: boolean, startId: string | null, mousePos: { x: number, y: number } | null } | null>(null);

    // Camera State
    const [camera, setCamera] = useState(initialState?.camera || { x: 0, y: 0, zoom: 1 });
    const isPanning = useRef(false);
    const lastPanPos = useRef<{ x: number, y: number } | null>(null);

    useEffect(() => {
        // Initialize Physics World
        const Engine = Matter.Engine;
        const Runner = Matter.Runner;
        const Bodies = Matter.Bodies;
        const Composite = Matter.Composite;

        const engine = Engine.create();
        engineRef.current = engine;

        engine.gravity.y = 0;
        engine.gravity.x = 0;

        // Create a larger boundary for the "infinite" canvas
        const ground = Bodies.rectangle(0, 5000, 10000, 60, { isStatic: true });
        const ceiling = Bodies.rectangle(0, -5000, 10000, 60, { isStatic: true });
        const leftWall = Bodies.rectangle(-5000, 0, 60, 10000, { isStatic: true });
        const rightWall = Bodies.rectangle(5000, 0, 60, 10000, { isStatic: true });

        Composite.add(engine.world, [ground, ceiling, leftWall, rightWall]);

        // Restore Windows from State
        if (initialState?.windows) {
            console.log("Restoring Windows:", initialState.windows.length);
            initialState.windows.forEach((w: WindowState) => {
                spawnWindow(w.url, w.x, w.y, w.width, w.height, w.scale, w.id, true);

                // Restore state but UNFREEZE to prevent immediate freezing on reload
                const body = bodiesMap.current.get(w.id);
                if (body) {
                    (body as any).windowFrozen = false; // Unfreeze on load
                    (body as any).windowPinned = w.pinned;
                    (body as any).windowPreviousScale = w.previousScale;
                    (body as any).windowLastInteraction = Date.now(); // Reset interaction timer
                }
            });
        }

        const runner = Runner.create();
        runnerRef.current = runner;
        Runner.run(runner, engine);

        let animationFrameId: number;
        const updateLoop = () => {
            const now = Date.now();
            const INACTIVITY_TIMEOUT = 3 * 60 * 1000; // 3 minutes

            const newWindows: WindowState[] = [];
            bodiesMap.current.forEach((body, id) => {
                // Retrieve custom dimensions stored on the body
                const width = (body as any).windowWidth || 400;
                const height = (body as any).windowHeight || 300;
                const scale = (body as any).windowScale || 1;
                let frozen = (body as any).windowFrozen || false;
                const pinned = (body as any).windowPinned || false;
                const lastInteraction = (body as any).windowLastInteraction || now;
                const previousScale = (body as any).windowPreviousScale;

                // Auto-Freeze Logic
                if (!pinned && !frozen && (now - lastInteraction > INACTIVITY_TIMEOUT)) {
                    frozen = true;
                    (body as any).windowFrozen = true;
                }

                newWindows.push({
                    id: id,
                    url: body.label,
                    x: body.position.x,
                    y: body.position.y,
                    angle: body.angle,
                    width: width,
                    height: height,
                    scale: scale,
                    frozen: frozen,
                    pinned: pinned,
                    lastInteractionTime: lastInteraction,
                    previousScale: previousScale
                });
            });
            setWindows(newWindows);
            animationFrameId = requestAnimationFrame(updateLoop);
        };
        updateLoop();

        return () => {
            cancelAnimationFrame(animationFrameId);
            Runner.stop(runner);
            Engine.clear(engine);
            bodiesMap.current.clear(); // Clear bodies map on unmount
        };
    }, []);

    // Auto-Save Logic
    useEffect(() => {
        const saveState = () => {
            // Build windows array directly from bodiesMap to avoid race conditions
            const currentWindows = Array.from(bodiesMap.current.entries()).map(([id, body]) => ({
                id,
                url: body.label,
                x: body.position.x,
                y: body.position.y,
                angle: body.angle,
                width: (body as any).windowWidth || 400,
                height: (body as any).windowHeight || 300,
                scale: (body as any).windowScale || 1,
                frozen: (body as any).windowFrozen || false,
                pinned: (body as any).windowPinned || false,
                lastInteractionTime: (body as any).windowLastInteraction || Date.now(),
                previousScale: (body as any).windowPreviousScale
            }));

            console.log("Saving State. Windows:", currentWindows.length);
            const state = {
                windows: currentWindows,
                connections,
                camera
            };
            localStorage.setItem('nebula-state', JSON.stringify(state));
        };

        const timeoutId = setTimeout(saveState, 300); // Debounce 300ms
        return () => clearTimeout(timeoutId);
    }, [windows, connections, camera]);

    // Handle Reset Canvas
    useEffect(() => {
        const handleResetCanvas = () => {
            localStorage.removeItem('nebula-state');
            window.location.reload();
        };
        window.addEventListener('reset-canvas', handleResetCanvas);
        return () => window.removeEventListener('reset-canvas', handleResetCanvas);
    }, []);

    // Mouse Interaction for Dragging & Linking
    useEffect(() => {
        const handleGlobalMouseMove = (e: MouseEvent) => {
            // Handle Window Dragging
            if (isDragging && draggedBodyRef.current && lastMousePos.current) {
                const deltaX = (e.clientX - lastMousePos.current.x) / camera.zoom;
                const deltaY = (e.clientY - lastMousePos.current.y) / camera.zoom;

                Matter.Body.setPosition(draggedBodyRef.current, {
                    x: draggedBodyRef.current.position.x + deltaX,
                    y: draggedBodyRef.current.position.y + deltaY
                });

                lastMousePos.current = { x: e.clientX, y: e.clientY };
            }

            // Handle Camera Panning
            if (isPanning.current && lastPanPos.current) {
                const deltaX = e.clientX - lastPanPos.current.x;
                const deltaY = e.clientY - lastPanPos.current.y;

                setCamera(prev => ({
                    ...prev,
                    x: prev.x + deltaX,
                    y: prev.y + deltaY
                }));

                lastPanPos.current = { x: e.clientX, y: e.clientY };
            }

            // Handle Link Dragging
            if (linkingState?.isLinking) {
                const worldMouseX = (e.clientX - camera.x) / camera.zoom;
                const worldMouseY = (e.clientY - camera.y) / camera.zoom;

                setLinkingState(prev => prev ? { ...prev, mousePos: { x: worldMouseX, y: worldMouseY } } : null);
            }
        };

        const handleGlobalMouseUp = (e: MouseEvent) => {
            // Handle Link Drop
            if (linkingState?.isLinking && linkingState.startId) {
                // Check if dropped on a window
                const mouseX = (e.clientX - camera.x) / camera.zoom;
                const mouseY = (e.clientY - camera.y) / camera.zoom;

                const targetWindow = windows.find(w => {
                    if (w.id === linkingState.startId) return false; // Don't link to self
                    const halfW = w.width / 2;
                    const halfH = w.height / 2;
                    return (
                        mouseX >= w.x - halfW &&
                        mouseX <= w.x + halfW &&
                        mouseY >= w.y - halfH &&
                        mouseY <= w.y + halfH
                    );
                });

                if (targetWindow) {
                    // Create Connection
                    const newConnId = `${linkingState.startId}-${targetWindow.id}`;
                    // Check duplicates
                    if (!connections.find(c => c.id === newConnId || c.id === `${targetWindow.id}-${linkingState.startId}`)) {
                        setConnections(prev => [
                            ...prev,
                            { id: newConnId, from: linkingState.startId!, to: targetWindow.id }
                        ]);
                    }
                }
                setLinkingState(null);
            }

            if (isDragging && draggedBodyRef.current) {
                Matter.Body.setStatic(draggedBodyRef.current, true);
                draggedBodyRef.current = null;
                setIsDragging(false);
            }
            isPanning.current = false;
        };

        window.addEventListener('mousemove', handleGlobalMouseMove);
        window.addEventListener('mouseup', handleGlobalMouseUp);

        return () => {
            window.removeEventListener('mousemove', handleGlobalMouseMove);
            window.removeEventListener('mouseup', handleGlobalMouseUp);
        };
    }, [isDragging, camera.zoom, linkingState, windows, connections]);

    // Handle Reset View
    useEffect(() => {
        const handleResetView = () => {
            setCamera({ x: 0, y: 0, zoom: 1 });
        };
        window.addEventListener('reset-view', handleResetView);
        return () => window.removeEventListener('reset-view', handleResetView);
    }, []);

    // Handle Wheel (Non-passive to allow preventDefault)
    useEffect(() => {
        const element = containerRef.current;
        if (!element) return;

        const handleWheel = (e: WheelEvent) => {
            e.preventDefault(); // Stop browser native zoom

            const zoomSensitivity = 0.001;
            const delta = -e.deltaY * zoomSensitivity;
            const newZoom = Math.min(Math.max(camera.zoom + delta, 0.1), 5);

            const mouseX = e.clientX;
            const mouseY = e.clientY;
            const worldMouseX = (mouseX - camera.x) / camera.zoom;
            const worldMouseY = (mouseY - camera.y) / camera.zoom;

            const newCameraX = mouseX - worldMouseX * newZoom;
            const newCameraY = mouseY - worldMouseY * newZoom;

            setCamera({
                x: newCameraX,
                y: newCameraY,
                zoom: newZoom
            });
        };

        element.addEventListener('wheel', handleWheel, { passive: false });
        return () => element.removeEventListener('wheel', handleWheel);
    }, [camera]);

    useEffect(() => {
        const handleSpawnRequest = (e: Event) => {
            const customEvent = e as CustomEvent;
            const url = customEvent.detail.url;
            const id = Math.random().toString(36).substr(2, 9);

            // Spawn in center of screen, converted to world coordinates
            const screenX = window.innerWidth / 2;
            const screenY = window.innerHeight / 2;
            const worldX = (screenX - camera.x) / camera.zoom;
            const worldY = (screenY - camera.y) / camera.zoom;

            // Adaptive Sizing: Calculate dimensions based on zoom
            const baseWidth = 400;
            const baseHeight = 300;
            const width = baseWidth / camera.zoom;
            const height = baseHeight / camera.zoom;

            // Smart Scaling: Scale content inversely to zoom
            const scale = 1 / camera.zoom;

            spawnWindow(url, worldX, worldY, width, height, scale, id, false);
        };

        window.addEventListener('spawn-window-request', handleSpawnRequest);
        return () => {
            window.removeEventListener('spawn-window-request', handleSpawnRequest);
        };
    }, [camera]);

    const isMediaSite = (url: string) => {
        const mediaDomains = ['youtube.com', 'youtu.be', 'spotify.com', 'soundcloud.com', 'twitch.tv', 'vimeo.com', 'dailymotion.com'];
        try {
            const hostname = new URL(url).hostname;
            return mediaDomains.some(domain => hostname.includes(domain));
        } catch {
            return false;
        }
    };

    const spawnWindow = (url: string, x: number, y: number, width: number, height: number, scale: number, id: string, isRemote: boolean) => {
        if (!engineRef.current) return;

        const body = Matter.Bodies.rectangle(x, y, width, height, {
            chamfer: { radius: 10 },
            isStatic: true,
            label: url
        });

        // Store dimensions on the body for retrieval in updateLoop
        (body as any).windowWidth = width;
        (body as any).windowHeight = height;
        (body as any).windowScale = scale;
        (body as any).windowFrozen = false; // Default not frozen
        (body as any).windowPinned = isMediaSite(url); // Auto-pin media sites
        (body as any).windowLastInteraction = Date.now(); // Initialize interaction time

        bodiesMap.current.set(id, body);
        Matter.Composite.add(engineRef.current.world, body);

        setWindowZIndexes(prev => {
            const newMap = new Map(prev);
            newMap.set(id, zIndexCounter.current++);
            return newMap;
        });

        if (!isRemote) {
            socketRef.current?.emit('spawn-window', { url, x, y, width, height, scale, id });
        }
    };

    const handleWindowResize = (id: string, newWidth: number, newHeight: number) => {
        const body = bodiesMap.current.get(id);
        if (!body || !engineRef.current) return;

        const currentWidth = (body as any).windowWidth;
        const currentHeight = (body as any).windowHeight;

        const scaleX = newWidth / currentWidth;
        const scaleY = newHeight / currentHeight;

        Matter.Body.scale(body, scaleX, scaleY);

        (body as any).windowWidth = newWidth;
        (body as any).windowHeight = newHeight;

        const deltaX = (newWidth - currentWidth) / 2;
        const deltaY = (newHeight - currentHeight) / 2;

        Matter.Body.setPosition(body, {
            x: body.position.x + deltaX,
            y: body.position.y + deltaY
        });
    };

    const handleToggleFreeze = (id: string) => {
        const body = bodiesMap.current.get(id);
        if (!body) return;

        // This is now primarily used for "Wake" action
        (body as any).windowFrozen = false;
        (body as any).windowLastInteraction = Date.now();
    };

    const handleWindowInteraction = (id: string) => {
        const body = bodiesMap.current.get(id);
        if (!body) return;

        (body as any).windowLastInteraction = Date.now();

        // Also wake if frozen?
        if ((body as any).windowFrozen) {
            (body as any).windowFrozen = false;
        }
    };

    const handleResetScale = (id: string) => {
        const body = bodiesMap.current.get(id);
        if (!body || !engineRef.current) return;

        const currentScale = (body as any).windowScale || 1;
        const newScale = 1 / camera.zoom; // Reset to 1:1 visual size

        // Store previous scale if not already stored (or update it)
        (body as any).windowPreviousScale = currentScale;

        // Apply new scale
        const scaleFactor = newScale / currentScale;
        Matter.Body.scale(body, scaleFactor, scaleFactor);
        (body as any).windowScale = newScale;
        (body as any).windowWidth = (body as any).windowWidth * scaleFactor;
        (body as any).windowHeight = (body as any).windowHeight * scaleFactor;
    };

    const handleRevertScale = (id: string) => {
        const body = bodiesMap.current.get(id);
        if (!body || !engineRef.current) return;

        const previousScale = (body as any).windowPreviousScale;
        if (!previousScale) return;

        const currentScale = (body as any).windowScale || 1;
        const scaleFactor = previousScale / currentScale;

        Matter.Body.scale(body, scaleFactor, scaleFactor);
        (body as any).windowScale = previousScale;
        (body as any).windowWidth = (body as any).windowWidth * scaleFactor;
        (body as any).windowHeight = (body as any).windowHeight * scaleFactor;

        // Clear previous scale after reverting
        delete (body as any).windowPreviousScale;
    };

    const handleWindowClick = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        handleWindowInteraction(id);
        setWindowZIndexes(prev => {
            const newMap = new Map(prev);
            newMap.set(id, zIndexCounter.current++);
            return newMap;
        });
    };

    const handleWindowDragStart = (id: string, e: React.MouseEvent) => {
        e.stopPropagation(); // Prevent panning when clicking a window

        const body = bodiesMap.current.get(id);
        if (!body) return;

        handleWindowInteraction(id); // Register interaction

        setWindowZIndexes(prev => {
            const newMap = new Map(prev);
            newMap.set(id, zIndexCounter.current++);
            return newMap;
        });

        const target = e.target as HTMLElement;
        const isHeader = target.closest('.window-header');

        if (!isHeader) return;

        draggedBodyRef.current = body;
        lastMousePos.current = { x: e.clientX, y: e.clientY };
        setIsDragging(true);
        Matter.Body.setStatic(body, true);
    };

    const handleCloseWindow = (id: string) => {
        const body = bodiesMap.current.get(id);
        if (body && engineRef.current) {
            Matter.Composite.remove(engineRef.current.world, body);
            bodiesMap.current.delete(id);
        }
        setConnections(prev => prev.filter(c => c.from !== id && c.to !== id));

        // Force immediate save after closing to prevent stale data
        setTimeout(() => {
            const state = {
                windows: Array.from(bodiesMap.current.entries()).map(([id, body]) => ({
                    id,
                    url: body.label,
                    x: body.position.x,
                    y: body.position.y,
                    angle: body.angle,
                    width: (body as any).windowWidth || 400,
                    height: (body as any).windowHeight || 300,
                    scale: (body as any).windowScale || 1,
                    frozen: (body as any).windowFrozen || false,
                    pinned: (body as any).windowPinned || false,
                    lastInteractionTime: (body as any).windowLastInteraction || Date.now(),
                    previousScale: (body as any).windowPreviousScale
                })),
                connections: connections.filter(c => c.from !== id && c.to !== id),
                camera
            };
            localStorage.setItem('nebula-state', JSON.stringify(state));
            console.log("Immediate save after close. Windows:", state.windows.length);
        }, 100);
    };

    const handlePanStart = (e: React.MouseEvent) => {
        isPanning.current = true;
        lastPanPos.current = { x: e.clientX, y: e.clientY };
    };

    const handleLinkStart = (id: string, e: React.MouseEvent) => {
        const worldMouseX = (e.clientX - camera.x) / camera.zoom;
        const worldMouseY = (e.clientY - camera.y) / camera.zoom;
        setLinkingState({
            isLinking: true,
            startId: id,
            mousePos: { x: worldMouseX, y: worldMouseY }
        });
    };

    // Helper to get window center
    const getWindowCenter = (id: string) => {
        const window = windows.find(w => w.id === id);
        if (!window) return { x: 0, y: 0 };
        return {
            x: window.x, // Matter.js bodies are centered
            y: window.y
        };
    };

    return (
        <div
            ref={containerRef}
            className="w-full h-full overflow-hidden bg-gray-900 relative select-none"
            onMouseDown={handlePanStart}
        >
            {/* World Container */}
            <div
                className="absolute top-0 left-0 w-full h-full origin-top-left will-change-transform"
                style={{
                    transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`
                }}
            >
                {/* Connections Layer (SVG) */}
                <svg className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-visible" style={{ zIndex: 0 }}>
                    {connections.map(conn => {
                        const startWindow = windows.find(w => w.id === conn.from);
                        const endWindow = windows.find(w => w.id === conn.to);

                        if (!startWindow || !endWindow) return null;

                        const start = { x: startWindow.x, y: startWindow.y };
                        const end = { x: endWindow.x, y: endWindow.y };

                        // Bezier Curve Logic
                        const dx = end.x - start.x;
                        const dy = end.y - start.y;
                        const controlPoint1 = { x: start.x + dx * 0.5, y: start.y };
                        const controlPoint2 = { x: end.x - dx * 0.5, y: end.y };

                        // Calculate average scale for stroke width
                        const avgScale = (startWindow.scale + endWindow.scale) / 2;

                        return (
                            <path
                                key={conn.id}
                                d={`M ${start.x} ${start.y} C ${controlPoint1.x} ${controlPoint1.y}, ${controlPoint2.x} ${controlPoint2.y}, ${end.x} ${end.y}`}
                                stroke="#4a90e2"
                                strokeWidth={4 * avgScale}
                                fill="none"
                                strokeOpacity="0.6"
                            />
                        );
                    })}

                    {/* Temporary Drag Line */}
                    {linkingState?.isLinking && linkingState.startId && linkingState.mousePos && (
                        (() => {
                            const startWindow = windows.find(w => w.id === linkingState.startId);
                            if (!startWindow) return null;

                            const start = { x: startWindow.x, y: startWindow.y };
                            const end = linkingState.mousePos;
                            const dx = end.x - start.x;
                            const controlPoint1 = { x: start.x + dx * 0.5, y: start.y };
                            const controlPoint2 = { x: end.x - dx * 0.5, y: end.y };

                            return (
                                <path
                                    d={`M ${start.x} ${start.y} C ${controlPoint1.x} ${controlPoint1.y}, ${controlPoint2.x} ${controlPoint2.y}, ${end.x} ${end.y}`}
                                    stroke="#4a90e2"
                                    strokeWidth={4 * startWindow.scale}
                                    fill="none"
                                    strokeDasharray={`${10 * startWindow.scale},${10 * startWindow.scale}`}
                                    strokeOpacity="0.8"
                                />
                            );
                        })()
                    )}
                </svg>

                {windows.map(window => (
                    <BrowserWindow
                        key={window.id}
                        {...window}
                        scale={window.scale}
                        zoom={camera.zoom} // Pass current zoom level
                        onClose={handleCloseWindow}
                        onDragStart={handleWindowDragStart}
                        onResize={handleWindowResize}
                        onInteraction={handleWindowInteraction}
                        onToggleFreeze={handleToggleFreeze}
                        onResetScale={handleResetScale}
                        onRevertScale={handleRevertScale}
                        canRevert={!!window.previousScale}
                        isDragging={isDragging}
                        // Pass click handler for linking
                        onClick={(e) => handleWindowClick(window.id, e)}
                        onLinkStart={handleLinkStart}
                        style={{
                            position: 'absolute',
                            left: 0,
                            top: 0,
                            transform: `translate(${window.x - window.width / 2}px, ${window.y - window.height / 2}px) rotate(${window.angle}rad)`,
                            zIndex: windowZIndexes.get(window.id) || 10,
                            width: window.width,
                            height: window.height,
                            border: window.id === linkingState?.startId ? '2px solid #4a90e2' : undefined,
                            boxShadow: window.id === linkingState?.startId ? '0 0 20px #4a90e2' : undefined
                        }}
                    />
                ))}

                <div className="absolute top-[-5000px] left-[-5000px] w-[10000px] h-[10000px] pointer-events-none opacity-10"
                    style={{
                        backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)',
                        backgroundSize: '100px 100px'
                    }}
                />
            </div>

            <Toolbar onSpawn={(url) => {
                const event = new CustomEvent('spawn-window-request', { detail: { url } });
                window.dispatchEvent(event);
            }} />

            {/* Debug Overlay */}
            <div className="absolute bottom-4 left-4 text-white text-xs opacity-50 pointer-events-none">
                Camera: {Math.round(camera.x)}, {Math.round(camera.y)} | Zoom: {camera.zoom.toFixed(2)}x | Windows: {windows.length}
                {linkingState?.isLinking && <span className="ml-4 text-blue-400 font-bold">DRAG TO LINK...</span>}
            </div>
        </div>
    );
};

export default PhysicsCanvas;
