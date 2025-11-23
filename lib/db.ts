import Dexie, { Table } from 'dexie';

export interface WindowState {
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

export interface Connection {
    id: string;
    from: string;
    to: string;
}

export interface CameraState {
    x: number;
    y: number;
    zoom: number;
}

export interface CanvasState {
    id: number;
    windows: WindowState[];
    connections: Connection[];
    camera: CameraState;
    lastSaved: number;
}

export class NebulaDB extends Dexie {
    canvasState!: Table<CanvasState>;

    constructor() {
        super('NebulaDB');
        this.version(1).stores({
            canvasState: '++id, lastSaved'
        });
    }
}

export const db = new NebulaDB();

// Helper functions
export async function saveCanvasState(windows: WindowState[], connections: Connection[], camera: CameraState) {
    await db.canvasState.clear(); // Keep only latest state
    await db.canvasState.add({
        id: 1,
        windows,
        connections,
        camera,
        lastSaved: Date.now()
    });
}

export async function loadCanvasState(): Promise<CanvasState | null> {
    const state = await db.canvasState.get(1);
    return state || null;
}

export async function clearCanvasState() {
    await db.canvasState.clear();
}
