import { sys } from 'cc';

export type Mission = 'shortcut' | 'sidebar';
export type Tool = 'shuffle' | 'wildcard';
export type RewardResult = 'claimed' | 'waiting' | 'unavailable' | 'error';
type Options = { success: (result?: { canReceiveReward?: boolean }) => void; fail: () => void };
type Platform = {
    canIUse?: (name: string) => boolean;
    addShortcut?: (options: Options) => void;
    getShortcutMissionReward?: (options: Options) => void;
    startEntranceMission?: (options: Options) => void;
    getEntranceMissionReward?: (options: Options) => void;
    onShow?: (callback: () => void) => void;
    offShow?: (callback: () => void) => void;
};
type Ledger = { version: 1; shortcut: boolean; sidebar: boolean; shuffle: number; wildcard: number };
const METHODS = {
    shortcut: ['addShortcut', 'getShortcutMissionReward'],
    sidebar: ['startEntranceMission', 'getEntranceMissionReward'],
} as const;
export const REWARD_STORAGE_KEY = 'color-crush.revisit-rewards.v1';

// Both the current SDK namespace and the legacy tt runtime are supported.
const platform = (): Platform | undefined => {
    const host = globalThis as typeof globalThis & { TTMinis?: { game?: Platform }; tt?: Platform };
    return host.TTMinis?.game || host.tt;
};

export class RevisitRewards {
    private listeners = new Set<() => void>();
    private pending = new Map<string, Promise<RewardResult>>();
    private showPlatform?: Platform;
    constructor(private storage: Pick<Storage, 'getItem' | 'setItem'>, private getPlatform = platform,
        private timeoutMs = 10000) {}

    private read(): Ledger {
        const raw = this.storage.getItem(REWARD_STORAGE_KEY);
        if (!raw) return { version: 1, shortcut: false, sidebar: false, shuffle: 0, wildcard: 0 };
        const data = JSON.parse(raw) as Ledger;
        if (data.version !== 1 || typeof data.shortcut !== 'boolean' || typeof data.sidebar !== 'boolean'
            || !Number.isSafeInteger(data.shuffle) || data.shuffle < 0
            || !Number.isSafeInteger(data.wildcard) || data.wildcard < 0) throw new Error('Invalid reward save');
        return data;
    }
    private save(data: Ledger) {
        // Claim flags and inventory commit together; failed storage never grants a reward.
        this.storage.setItem(REWARD_STORAGE_KEY, JSON.stringify(data));
        for (const listener of this.listeners) listener();
    }
    subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
    claimed(kind: Mission) { try { return this.read()[kind]; } catch { return false; } }
    balance(tool: Tool) { try { return this.read()[tool]; } catch { return 0; } }
    consume(tool: Tool): boolean {
        try {
            const data = this.read();
            if (data[tool] <= 0) return false;
            data[tool]--;
            this.save(data);
            return true;
        } catch { return false; }
    }
    supported(kind: Mission): boolean {
        try {
            const api = this.getPlatform();
            return !!api && METHODS[kind].every(name => typeof api[name] === 'function' && api.canIUse?.(name) === true);
        } catch { return false; }
    }
    start() {
        const api = this.getPlatform();
        if (!this.showPlatform && api?.onShow) {
            try { api.onShow(this.refresh); this.showPlatform = api; } catch { /* Cocos resume also checks. */ }
        }
        this.refresh();
    }
    stop() {
        try { this.showPlatform?.offShow?.(this.refresh); } catch { /* Host may already be gone. */ }
        this.showPlatform = undefined;
    }
    refresh = () => { void this.check('shortcut'); void this.check('sidebar'); };

    private request(kind: Mission, action: boolean): Promise<RewardResult> {
        if (this.claimed(kind)) return Promise.resolve('claimed');
        if (!this.supported(kind)) return Promise.resolve('unavailable');
        const key = `${kind}:${action}`;
        const existing = this.pending.get(key);
        if (existing) return existing;
        const api = this.getPlatform()!;
        const promise = new Promise<RewardResult>(resolve => {
            let settled = false;
            const finish = (result: RewardResult) => {
                if (settled) return;
                settled = true; clearTimeout(timer); resolve(result);
            };
            const timer = setTimeout(() => finish('error'), this.timeoutMs);
            try {
                api[METHODS[kind][action ? 0 : 1]]!({
                    success: result => {
                        if (settled) return;
                        // Starting/opening the mission is never proof of completion.
                        if (action || result?.canReceiveReward !== true) { finish('waiting'); return; }
                        try {
                            const data = this.read();
                            if (!data[kind]) {
                                data[kind] = true; data.shuffle++; data.wildcard++;
                                this.save(data);
                            }
                            finish('claimed');
                        } catch { finish('error'); }
                    },
                    fail: () => finish('error'),
                });
            } catch { finish('error'); }
        });
        this.pending.set(key, promise);
        void promise.then(() => this.pending.delete(key));
        return promise;
    }
    check(kind: Mission) { return this.request(kind, false); }
    async begin(kind: Mission): Promise<RewardResult> {
        const result = await this.request(kind, true);
        return result === 'waiting' ? this.check(kind) : result;
    }
}

export const revisitRewards = new RevisitRewards({
    getItem: key => sys.localStorage.getItem(key),
    setItem: (key, value) => sys.localStorage.setItem(key, value),
});
