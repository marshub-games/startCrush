import { Scene, DisplayObject } from './Runtime';
import { revisitRewards, Tool } from './RevisitRewards';

// ── Grid layout (mobile portrait 480×800) ──
const BLOCK_SIZE = 42;
const GAP = 3;
const COLS = 10;
const ROWS = 10;
const CELL_SIZE = BLOCK_SIZE + GAP;          // 45
const GRID_SIZE = COLS * CELL_SIZE - GAP;    // 447
const OFFSET_X = Math.floor((480 - GRID_SIZE) / 2);  // 16
const OFFSET_Y = 310;                        // grid sits near bottom
const RADIUS = 8;

const COLORS: number[] = [0xf84848, 0x44ee44, 0x4499ff, 0xffff33, 0xee44ee];
const BASE_POINTS_PER_BLOCK = 10;
const GROUP_BONUS_PER_BLOCK = 5;
const FIRST_LEVEL_TARGET = 500;
const TARGET_INCREASE_PER_LEVEL = 250;
const SCORE_PROGRESS_WIDTH = 330;
const INITIAL_SHUFFLE_USES = 3;
const INITIAL_WILDCARD_USES = 3;

/** Larger groups are worth more per block: 10n + 5n(n - 2) = 5n². */
export function calculateGroupScore(groupSize: number): number {
    if (groupSize < 2) return 0;
    return groupSize * BASE_POINTS_PER_BLOCK
        + groupSize * (groupSize - 2) * GROUP_BONUS_PER_BLOCK;
}

/** Raise the goal steadily while keeping early levels approachable. */
export function getLevelTargetScore(level: number): number {
    const normalizedLevel = Math.max(1, Math.floor(level));
    return FIRST_LEVEL_TARGET + (normalizedLevel - 1) * TARGET_INCREASE_PER_LEVEL;
}

interface BlockData {
    img: DisplayObject;
    highlight: DisplayObject;
    star: DisplayObject;
    starShadow: DisplayObject;
    colorIndex: number;
}

export class PlayGame extends Scene {
    private grid: (BlockData | null)[][] = [];
    private score: number = 0;
    private level: number = 1;
    private targetScore: number = getLevelTargetScore(1);
    private scoreText: DisplayObject;
    private targetScoreText: DisplayObject;
    private scoreProgressFill: DisplayObject;
    private levelText: DisplayObject;
    private shuffleButton: DisplayObject;
    private shuffleIcon: DisplayObject;
    private shuffleLabel: DisplayObject;
    private shuffleUses: number = INITIAL_SHUFFLE_USES;
    private wildcardButton: DisplayObject;
    private wildcardIcon: DisplayObject;
    private wildcardLabel: DisplayObject;
    private wildcardMode: boolean = false;
    private wildcardUses: number = INITIAL_WILDCARD_USES;
    private isProcessing: boolean = false;
    private levelCompleteShown: boolean = false;
    private unsubscribeRewards?: () => void;
    private get totalShuffleUses() { return this.shuffleUses + revisitRewards.balance('shuffle'); }
    private get totalWildcardUses() { return this.wildcardUses + revisitRewards.balance('wildcard'); }

    private consumeTool(tool: Tool): boolean {
        // Free uses reset per run; earned inventory survives restart until actually spent.
        if (tool === 'shuffle' && this.shuffleUses > 0) { this.shuffleUses--; return true; }
        if (tool === 'wildcard' && this.wildcardUses > 0) { this.wildcardUses--; return true; }
        return revisitRewards.consume(tool);
    }

    constructor() {
        super('Game');
    }

    create(): void {
        this.cameras.main.setBackgroundColor(0x1a1a2e);

        // ═══ Generate rounded block textures (bypasses setRounded WebGL bug) ═══
        for (let i = 0; i < COLORS.length; i++) {
            const gfx = this.make.graphics({ add: false });
            gfx.fillStyle(COLORS[i], 1);
            gfx.fillRoundedRect(0, 0, BLOCK_SIZE, BLOCK_SIZE, RADIUS);
            gfx.generateTexture(`block_${i}`, BLOCK_SIZE, BLOCK_SIZE);
            gfx.destroy();
        }

        // ═══ Background image ═══
        const pageBg = this.add.image(240, 400, 'pageBg');
        pageBg.setDisplaySize(480, 800);
        pageBg.setDepth(-1);
        pageBg.setAlpha(0.35);

        // ═══ Header ═══
        // Header bar
        this.add.rectangle(240, 0, 480, 70, 0x0f0f1a, 0.6).setOrigin(0.5, 0).setDepth(0);

        // Colored accent line
        for (let i = 0; i < COLORS.length; i++) {
            const segW = 480 / COLORS.length;
            this.add.rectangle(i * segW, 70, segW, 3, COLORS[i], 0.7).setOrigin(0, 0).setDepth(0);
        }

        // ── Unified level and score HUD ──
        const hudPanel = this.add.rectangle(240, 31, 456, 52, 0xffffff, 0.09);
        hudPanel.setStrokeStyle(1, 0xffffff, 0.15);
        hudPanel.setDepth(1);

        this.add.rectangle(108, 31, 1, 34, 0xffffff, 0.16).setDepth(2);

        this.add.text(55, 17, 'LEVEL', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 9,
            color: '#ffffff'
        }).setOrigin(0.5).setAlpha(0.65).setDepth(2);

        this.levelText = this.add.text(55, 39, '1', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 20,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3,
            align: 'center'
        }).setOrigin(0.5).setDepth(2);

        this.add.rectangle(130, 24, 8, 8, 0xffff44, 0.95).setDepth(2).setAngle(45);

        this.add.text(146, 24, 'SCORE', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 10,
            color: '#ffffff'
        }).setOrigin(0, 0.5).setAlpha(0.75).setDepth(2);

        this.scoreText = this.add.text(300, 24, '0', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 20,
            color: '#ffff44',
            stroke: '#000000',
            strokeThickness: 4,
            align: 'right'
        }).setOrigin(1, 0.5).setDepth(2);

        this.add.text(312, 25, '/', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 13,
            color: '#ffffff'
        }).setOrigin(0.5).setAlpha(0.55).setDepth(2);

        this.targetScoreText = this.add.text(323, 25, `${this.targetScore}`, {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 14,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 2
        }).setOrigin(0, 0.5).setDepth(2);

        this.add.rectangle(126, 51, SCORE_PROGRESS_WIDTH, 6, 0x000000, 0.45)
            .setOrigin(0, 0.5)
            .setDepth(2);
        this.scoreProgressFill = this.add.rectangle(126, 51, SCORE_PROGRESS_WIDTH, 6, 0xffff44, 1)
            .setOrigin(0, 0.5)
            .setScale(0, 1)
            .setDepth(3);

        // ── Cartoon refresh button (below score) ──
        const rfX = 155;
        const rfY = 120;
        const rfW = 142;
        const rfH = 36;
        const wildcardX = 325;
        const wildcardW = 160;

        // Generate rounded button texture
        const rfGfx = this.make.graphics(undefined, false);
        rfGfx.fillStyle(0xff8844, 1);
        rfGfx.fillRoundedRect(0, 0, rfW, rfH, 12);
        rfGfx.lineStyle(2.5, 0xffcc44, 1);
        rfGfx.strokeRoundedRect(0, 0, rfW, rfH, 12);
        rfGfx.generateTexture('btn_refresh', rfW, rfH);
        rfGfx.destroy();

        const wildcardGfx = this.make.graphics(undefined, false);
        wildcardGfx.fillStyle(0x4a9cff, 1);
        wildcardGfx.fillRoundedRect(0, 0, wildcardW, rfH, 12);
        wildcardGfx.lineStyle(2.5, 0x8fe7ff, 1);
        wildcardGfx.strokeRoundedRect(0, 0, wildcardW, rfH, 12);
        wildcardGfx.generateTexture('btn_wildcard', wildcardW, rfH);
        wildcardGfx.destroy();

        // Level-complete bar texture
        const barGfx = this.make.graphics(undefined, false);
        barGfx.fillStyle(0x000000, 0.75);
        barGfx.fillRoundedRect(0, 0, 380, 58, 10);
        barGfx.lineStyle(2, 0xffff44, 0.8);
        barGfx.strokeRoundedRect(0, 0, 380, 58, 10);
        barGfx.generateTexture('lvl_bar', 380, 58);
        barGfx.destroy();

        // Next-level button texture
        const nxGfx = this.make.graphics(undefined, false);
        nxGfx.fillStyle(0x44ee44, 1);
        nxGfx.fillRoundedRect(0, 0, 108, 36, 8);
        nxGfx.lineStyle(2, 0xffffff, 0.35);
        nxGfx.strokeRoundedRect(0, 0, 108, 36, 8);
        nxGfx.generateTexture('btn_next', 108, 36);
        nxGfx.destroy();

        this.shuffleButton = this.add.image(rfX, rfY, 'btn_refresh');
        this.shuffleButton.setDepth(2);
        this.shuffleButton.setInteractive({ cursor: 'pointer' });

        this.shuffleIcon = this.add.text(rfX - 35, rfY, '🎲', {
            fontSize: 20,
            align: 'center'
        }).setOrigin(0.5).setDepth(3);

        this.shuffleLabel = this.add.text(rfX + 13, rfY, `Shuffle ×${INITIAL_SHUFFLE_USES}`, {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 13,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3,
            align: 'center'
        }).setOrigin(0.5).setDepth(3);

        // Bouncy idle animation
        this.tweens.add({
            targets: [this.shuffleButton, this.shuffleIcon, this.shuffleLabel],
            scaleX: 1.04,
            scaleY: 1.04,
            duration: 600,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // Hover / press
        this.shuffleButton.on('pointerover', () => {
            if (this.totalShuffleUses > 0) {
                this.tweens.add({ targets: [this.shuffleButton, this.shuffleIcon, this.shuffleLabel], scaleX: 1.12, scaleY: 1.12, duration: 100, ease: 'Quad.easeOut' });
            }
        });
        this.shuffleButton.on('pointerout', () => {
            this.tweens.add({ targets: [this.shuffleButton, this.shuffleIcon, this.shuffleLabel], scaleX: 1.04, scaleY: 1.04, duration: 100, ease: 'Quad.easeOut' });
        });
        this.shuffleButton.on('pointerdown', () => {
            if (this.isProcessing || this.levelCompleteShown || this.totalShuffleUses <= 0) return;

            this.tweens.add({
                targets: this.shuffleIcon,
                angle: 360,
                duration: 500,
                ease: 'Quad.easeInOut',
                onComplete: () => { this.shuffleIcon.angle = 0; }
            });
            this.shuffleBoard();
        });

        this.wildcardButton = this.add.image(wildcardX, rfY, 'btn_wildcard');
        this.wildcardButton.setDepth(2);
        this.wildcardButton.setInteractive({ cursor: 'pointer' });

        this.wildcardIcon = this.add.text(wildcardX - 50, rfY, '✦', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 20,
            color: '#ffff66',
            stroke: '#000000',
            strokeThickness: 3
        }).setOrigin(0.5).setDepth(3);

        this.wildcardLabel = this.add.text(wildcardX + 14, rfY, `Wildcard ×${INITIAL_WILDCARD_USES}`, {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 13,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 3,
            align: 'center'
        }).setOrigin(0.5).setDepth(3);

        this.wildcardButton.on('pointerover', () => {
            if (this.totalWildcardUses > 0) {
                this.tweens.add({
                    targets: [this.wildcardButton, this.wildcardIcon, this.wildcardLabel],
                    scaleX: 1.08,
                    scaleY: 1.08,
                    duration: 100,
                    ease: 'Quad.easeOut'
                });
            }
        });
        this.wildcardButton.on('pointerout', () => {
            this.tweens.add({
                targets: [this.wildcardButton, this.wildcardIcon, this.wildcardLabel],
                scaleX: 1,
                scaleY: 1,
                duration: 100,
                ease: 'Quad.easeOut'
            });
        });
        this.wildcardButton.on('pointerdown', () => this.toggleWildcardMode());

        this.score = 0;
        this.level = 1;
        this.targetScore = getLevelTargetScore(this.level);
        this.shuffleUses = INITIAL_SHUFFLE_USES;
        this.wildcardMode = false;
        this.wildcardUses = INITIAL_WILDCARD_USES;
        this.grid = [];
        this.isProcessing = false;
        this.updateShuffleButton();
        this.updateWildcardButton();

        this.unsubscribeRewards = revisitRewards.subscribe(() => {
            this.updateShuffleButton();
            this.updateWildcardButton();
        });
        this.generateGrid();
        this.checkGameOver();
    }

    /** Pixel X for a grid column (center of block) */
    private getCellX(col: number): number {
        return OFFSET_X + col * CELL_SIZE + BLOCK_SIZE / 2;
    }

    /** Pixel Y for a grid row (center of block) */
    private getCellY(row: number): number {
        return OFFSET_Y + row * CELL_SIZE + BLOCK_SIZE / 2;
    }

    /** Fill the grid with random-colored blocks */
    private generateGrid(): void {
        for (let col = 0; col < COLS; col++) {
            this.grid[col] = [];
            for (let row = 0; row < ROWS; row++) {
                const colorIndex = Math.floor(Math.random() * COLORS.length);
                const x = this.getCellX(col);
                const y = this.getCellY(row);

                // Rounded block (image from pre-rendered texture)
                const img = this.add.image(x, y, `block_${colorIndex}`);
                img.setDepth(1);
                img.setInteractive({ cursor: 'pointer' });

                // Gloss highlight (top-left shine)
                const hSize = BLOCK_SIZE * 0.5;
                const hOff = BLOCK_SIZE * 0.15;
                const highlight = this.add.rectangle(x - hOff, y - hOff, hSize, hSize, 0xffffff, 0.1);
                highlight.setDepth(4);

                // Shadow star (offset, dark, for 3D depth)
                const starShadow = this.add.star(x + 1.5, y + 1.5, 5, 5, 11, 0x000000, 0.15);
                starShadow.setDepth(3);

                // Main star (white, on top)
                const star = this.add.star(x, y, 5, 5, 11, 0xffffff, 0.35);
                star.setDepth(3);

                // Click handler (resolve position dynamically)
                img.on('pointerdown', () => this.onBlockClick(img));
                img.on('pointerover', () => {
                    if (!this.isProcessing) {
                        this.tweens.add({ targets: img, scaleX: 1.1, scaleY: 1.1, duration: 100, ease: 'Quad.easeOut' });
                    }
                });
                img.on('pointerout', () => {
                    this.tweens.add({ targets: img, scaleX: 1, scaleY: 1, duration: 100, ease: 'Quad.easeOut' });
                });

                this.grid[col][row] = { img, highlight, star, starShadow, colorIndex };
            }
        }
    }

    /** Find a block's current grid position (it may have moved via gravity/shift) */
    private findBlockPosition(img: DisplayObject): { col: number; row: number } | null {
        for (let c = 0; c < COLS; c++) {
            for (let r = 0; r < ROWS; r++) {
                if (this.grid[c]?.[r]?.img === img) {
                    return { col: c, row: r };
                }
            }
        }
        return null;
    }

    /** Handle block click — flood-fill eliminate connected same-color group */
    private onBlockClick(img: DisplayObject): void {
        if (this.isProcessing) return;

        const pos = this.findBlockPosition(img);
        if (!pos) return;

        const block = this.grid[pos.col]?.[pos.row];
        if (!block) return;

        if (this.wildcardMode && this.totalWildcardUses > 0) {
            this.useWildcard(pos.col, pos.row, block);
            return;
        }

        // Find all connected same-color blocks (4-directional flood fill)
        const group = this.findConnectedGroup(pos.col, pos.row, block.colorIndex);
        if (group.length < 2) {
            // Isolated block — shake feedback
            this.tweens.add({
                targets: [block.img, block.highlight, block.star, block.starShadow],
                scaleX: 0.8,
                scaleY: 0.8,
                duration: 80,
                yoyo: true,
                ease: 'Quad.easeInOut'
            });
            return;
        }

        // Eliminate the entire connected group
        this.playEliminationSound(group.length);
        this.isProcessing = true;
        const targets: DisplayObject[] = [];
        for (const cell of group) {
            const b = this.grid[cell.col]![cell.row]!;
            targets.push(b.img, b.highlight, b.star, b.starShadow);
        }

        this.tweens.add({
            targets,
            alpha: 0,
            scaleX: 0,
            scaleY: 0,
            duration: 200,
            ease: 'Quad.easeIn',
            onComplete: () => {
                const earnedScore = calculateGroupScore(group.length);
                const scoreX = group.reduce((sum, cell) => sum + this.getCellX(cell.col), 0) / group.length;
                const scoreY = group.reduce((sum, cell) => sum + this.getCellY(cell.row), 0) / group.length;

                for (const cell of group) {
                    const b = this.grid[cell.col]![cell.row]!;
                    b.img.destroy();
                    b.highlight.destroy();
                    b.star.destroy();
                    b.starShadow.destroy();
                    this.grid[cell.col]![cell.row] = null;
                }

                this.score += earnedScore;
                this.updateScoreDisplay(true);
                this.showScorePopup(scoreX, scoreY, earnedScore, group.length);

                this.applyGravity(() => {
                    this.shiftLeft(() => {
                        this.isProcessing = false;
                        this.checkLevelComplete();
                        if (!this.levelCompleteShown) this.checkGameOver();
                    });
                });
            }
        });
    }

    /** Toggle selection mode for the once-per-level wildcard removal. */
    private toggleWildcardMode(): void {
        if (this.isProcessing || this.levelCompleteShown || this.totalWildcardUses <= 0) return;

        this.wildcardMode = !this.wildcardMode;
        this.updateWildcardButton();
        this.setBlocksSelectable(this.wildcardMode);
    }

    /** Keep the wildcard button's active, available and exhausted states in sync. */
    private updateWildcardButton(): void {
        const available = this.totalWildcardUses > 0;
        this.wildcardButton.setAlpha(available ? 1 : 0.42);
        this.wildcardIcon.setAlpha(available ? 1 : 0.42);
        this.wildcardLabel.setAlpha(available ? 1 : 0.42);
        this.wildcardLabel.setText(this.wildcardMode ? 'Cancel' : `Wildcard ×${this.totalWildcardUses}`);

        if (this.wildcardMode) {
            this.wildcardButton.setTint(0xffff88);
            this.wildcardIcon.setScale(1.2);
        } else {
            this.wildcardButton.clearTint();
            this.wildcardIcon.setScale(1);
        }

        if (available) {
            this.wildcardButton.setInteractive({ cursor: 'pointer' });
        } else {
            this.wildcardButton.disableInteractive();
        }
    }

    /** Brighten block markers while any single block can be selected. */
    private setBlocksSelectable(selectable: boolean): void {
        for (let col = 0; col < COLS; col++) {
            for (let row = 0; row < ROWS; row++) {
                const block = this.grid[col]?.[row];
                if (block) block.star.setAlpha(selectable ? 0.9 : 0.35);
            }
        }
    }

    /** Remove one selected block without awarding score. */
    private useWildcard(col: number, row: number, block: BlockData): void {
        if (!this.consumeTool('wildcard')) return;
        this.playEliminationSound(1, true);
        this.isProcessing = true;
        this.wildcardMode = false;
        this.setBlocksSelectable(false);
        this.updateWildcardButton();

        const x = this.getCellX(col);
        const y = this.getCellY(row);
        const burst = this.add.text(x, y, '✦', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 38,
            color: '#ffff66',
            stroke: '#000000',
            strokeThickness: 4
        }).setOrigin(0.5).setDepth(7);

        this.tweens.add({
            targets: burst,
            alpha: 0,
            scaleX: 1.8,
            scaleY: 1.8,
            duration: 420,
            ease: 'Quad.easeOut',
            onComplete: () => burst.destroy()
        });

        this.tweens.add({
            targets: [block.img, block.highlight, block.star, block.starShadow],
            alpha: 0,
            scaleX: 0,
            scaleY: 0,
            angle: 180,
            duration: 220,
            ease: 'Back.easeIn',
            onComplete: () => {
                block.img.destroy();
                block.highlight.destroy();
                block.star.destroy();
                block.starShadow.destroy();
                this.grid[col]![row] = null;

                this.applyGravity(() => {
                    this.shiftLeft(() => {
                        this.isProcessing = false;
                        this.checkGameOver();
                    });
                });
            }
        });
    }

    /** Play a short synthesized chime that becomes richer for larger groups. */
    private playEliminationSound(groupSize: number, wildcard: boolean = false): void {
        this.playChime(groupSize, wildcard);
    }

    /** Refresh the score values and progress without changing the header layout. */
    private updateScoreDisplay(animate: boolean): void {
        const progress = Math.min(this.score / this.targetScore, 1);
        this.scoreText.setText(`${this.score}`);
        this.targetScoreText.setText(`${this.targetScore}`);

        this.tweens.killTweensOf(this.scoreProgressFill);
        this.tweens.killTweensOf(this.scoreText);

        if (!animate) {
            this.scoreProgressFill.setScale(progress, 1);
            this.scoreText.setScale(1);
            return;
        }

        this.tweens.add({
            targets: this.scoreProgressFill,
            scaleX: progress,
            duration: 280,
            ease: 'Quad.easeOut'
        });
        this.tweens.add({
            targets: this.scoreText,
            scaleX: 1.16,
            scaleY: 1.16,
            duration: 100,
            yoyo: true,
            ease: 'Quad.easeOut'
        });
    }

    /** Show the score earned by the latest elimination near the removed group. */
    private showScorePopup(x: number, y: number, score: number, groupSize: number): void {
        const isLargeGroup = groupSize >= 5;
        const popup = this.add.text(x, y, `+${score}`, {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: isLargeGroup ? 28 : 22,
            color: isLargeGroup ? '#ffff44' : '#ffffff',
            stroke: '#000000',
            strokeThickness: 4,
            align: 'center'
        }).setOrigin(0.5).setDepth(7);

        this.tweens.add({
            targets: popup,
            y: y - 45,
            alpha: 0,
            scaleX: isLargeGroup ? 1.2 : 1,
            scaleY: isLargeGroup ? 1.2 : 1,
            duration: 650,
            ease: 'Quad.easeOut',
            onComplete: () => popup.destroy()
        });
    }

    /** BFS flood-fill: find all same-color blocks connected (4-directional) */
    private findConnectedGroup(col: number, row: number, colorIndex: number): { col: number; row: number }[] {
        const visited = new Set<string>();
        const queue: { col: number; row: number }[] = [{ col, row }];
        const result: { col: number; row: number }[] = [];
        visited.add(`${col},${row}`);

        const dirs = [
            { dc: 1, dr: 0 },
            { dc: -1, dr: 0 },
            { dc: 0, dr: 1 },
            { dc: 0, dr: -1 }
        ];

        while (queue.length > 0) {
            const curr = queue.shift()!;
            result.push(curr);

            for (const d of dirs) {
                const nc = curr.col + d.dc;
                const nr = curr.row + d.dr;
                const key = `${nc},${nr}`;
                if (nc >= 0 && nc < COLS && nr >= 0 && nr < ROWS && !visited.has(key)) {
                    const neighbor = this.grid[nc]?.[nr];
                    if (neighbor && neighbor.colorIndex === colorIndex) {
                        visited.add(key);
                        queue.push({ col: nc, row: nr });
                    }
                }
            }
        }

        return result;
    }

    /** Gravity: blocks fall down to fill empty slots */
    private applyGravity(onComplete: () => void): void {
        const counter = { value: 0 };

        for (let col = 0; col < COLS; col++) {
            let writeRow = ROWS - 1;
            for (let row = ROWS - 1; row >= 0; row--) {
                if (this.grid[col]![row] !== null) {
                    if (row !== writeRow) {
                        const block = this.grid[col]![row]!;
                        const targetY = this.getCellY(writeRow);

                        counter.value++;
                        this.tweens.add({
                            targets: [block.img, block.highlight, block.star, block.starShadow],
                            y: targetY,
                            duration: 150,
                            ease: 'Quad.easeIn',
                            delay: (writeRow - row) * 30,
                            onComplete: () => { counter.value--; }
                        });

                        this.grid[col]![writeRow] = block;
                        this.grid[col]![row] = null;
                    }
                    writeRow--;
                }
            }
        }

        this.waitForTweens(counter, onComplete);
    }

    /** Shift columns left to fill completely empty columns */
    private shiftLeft(onComplete: () => void): void {
        const counter = { value: 0 };
        let writeCol = 0;

        for (let col = 0; col < COLS; col++) {
            const isEmpty = this.grid[col]!.every(cell => cell === null);

            if (!isEmpty) {
                if (col !== writeCol) {
                    for (let row = 0; row < ROWS; row++) {
                        const block = this.grid[col]![row];
                        if (block) {
                            const targetX = this.getCellX(writeCol);
                            counter.value++;
                            this.tweens.add({
                                targets: [block.img, block.highlight, block.star, block.starShadow],
                                x: targetX,
                                duration: 200,
                                ease: 'Quad.easeInOut',
                                delay: (col - writeCol) * 40,
                                onComplete: () => { counter.value--; }
                            });
                        }
                        this.grid[writeCol]![row] = block;
                    }
                    this.grid[col] = new Array(ROWS).fill(null);
                }
                writeCol++;
            }
        }

        this.waitForTweens(counter, onComplete);
    }

    /** Shuffle all blocks to new random positions */
    private shuffleBoard(): void {
        if (this.isProcessing || this.totalShuffleUses <= 0) return;

        if (this.wildcardMode) {
            this.wildcardMode = false;
            this.setBlocksSelectable(false);
            this.updateWildcardButton();
        }

        this.isProcessing = true;

        // Collect all blocks
        const blocks: BlockData[] = [];
        for (let col = 0; col < COLS; col++) {
            for (let row = 0; row < ROWS; row++) {
                const b = this.grid[col]?.[row];
                if (b) blocks.push(b);
            }
        }

        if (blocks.length < 2) {
            this.isProcessing = false;
            return;
        }

        if (!this.consumeTool('shuffle')) { this.isProcessing = false; return; }
        this.updateShuffleButton();

        // Fisher-Yates shuffle
        for (let i = blocks.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
        }

        // Place back into grid and animate to new positions
        const counter = { value: 0 };
        let idx = 0;
        for (let col = 0; col < COLS; col++) {
            for (let row = 0; row < ROWS; row++) {
                if (this.grid[col]![row] !== null) {
                    const block = blocks[idx++];
                    const tx = this.getCellX(col);
                    const ty = this.getCellY(row);

                    if (block.img.x !== tx || block.img.y !== ty) {
                        counter.value++;
                        const hOff = BLOCK_SIZE * 0.15;
                        const delay = Math.random() * 100;
                        this.tweens.add({
                            targets: block.img,
                            x: tx, y: ty, duration: 250, delay,
                            ease: 'Quad.easeInOut',
                        });
                        this.tweens.add({
                            targets: block.highlight,
                            x: tx - hOff, y: ty - hOff, duration: 250, delay,
                            ease: 'Quad.easeInOut',
                        });
                        this.tweens.add({
                            targets: block.starShadow,
                            x: tx + 1.5, y: ty + 1.5, duration: 250, delay,
                            ease: 'Quad.easeInOut',
                        });
                        this.tweens.add({
                            targets: block.star,
                            x: tx, y: ty, duration: 250, delay,
                            ease: 'Quad.easeInOut',
                            onComplete: () => { counter.value--; }
                        });
                    }
                    this.grid[col]![row] = block;
                }
            }
        }

        this.waitForTweens(counter, () => {
            this.isProcessing = false;
            this.checkGameOver();
        });
    }

    /** Keep the shuffle button count and disabled state in sync. */
    private updateShuffleButton(): void {
        const available = this.totalShuffleUses > 0;
        this.shuffleButton.setAlpha(available ? 1 : 0.42);
        this.shuffleIcon.setAlpha(available ? 1 : 0.42);
        this.shuffleLabel.setAlpha(available ? 1 : 0.42);
        this.shuffleLabel.setText(`Shuffle ×${this.totalShuffleUses}`);

        if (available) {
            this.shuffleButton.setInteractive({ cursor: 'pointer' });
        } else {
            this.shuffleButton.disableInteractive();
        }
    }

    /** Poll until tweens tracked by counter finish */
    private waitForTweens(counter: { value: number }, onComplete: () => void): void {
        if (counter.value <= 0) {
            onComplete();
            return;
        }
        const check = () => {
            if (counter.value <= 0) {
                onComplete();
            } else {
                this.time.delayedCall(50, check);
            }
        };
        check();
    }

    /** Check if level target reached, trigger celebration */
    private checkLevelComplete(): void {
        if (this.score >= this.targetScore && !this.levelCompleteShown) {
            this.levelCompleteShown = true;
            this.showLevelComplete();
        }
    }

    /** Level complete — show non-blocking notification with Next Level button */
    private showLevelComplete(): void {
        const barY = 205;

        const bar = this.add.image(240, barY, 'lvl_bar');
        bar.setDepth(8);

        const msg = this.add.text(155, barY, `Level ${this.level} Complete!`, {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 15,
            color: '#ffff44',
            stroke: '#000000',
            strokeThickness: 3,
            align: 'center'
        }).setOrigin(0.5).setDepth(9);

        const nextBtn = this.add.image(350, barY, 'btn_next');
        nextBtn.setDepth(9);
        nextBtn.setInteractive({ cursor: 'pointer' });

        const nextText = this.add.text(350, barY, 'Next →', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 15,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 2,
            align: 'center'
        }).setOrigin(0.5).setDepth(10);

        // Pulse the button
        this.tweens.add({
            targets: nextBtn,
            scaleX: 1.06,
            scaleY: 1.06,
            duration: 400,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // Advance to next level on tap
        let hasAdvanced = false;
        const advance = () => {
            if (hasAdvanced) return;
            hasAdvanced = true;

            bar.destroy();
            msg.destroy();
            nextBtn.destroy();
            nextText.destroy();

            this.level++;
            this.score = 0;
            this.targetScore = getLevelTargetScore(this.level);
            this.levelCompleteShown = false;
            this.wildcardMode = false;
            this.levelText.setText(`${this.level}`);
            this.updateScoreDisplay(false);
            this.updateShuffleButton();
            this.updateWildcardButton();

            // Regenerate board
            for (let col = 0; col < COLS; col++) {
                for (let row = 0; row < ROWS; row++) {
                    const b = this.grid[col]?.[row];
                    if (b) {
                        b.img.destroy();
                        b.highlight.destroy();
                        b.star.destroy();
                        b.starShadow.destroy();
                    }
                }
            }
            this.grid = [];
            this.isProcessing = false;
            this.generateGrid();
            this.checkGameOver();
        };

        nextBtn.on('pointerdown', advance);
    }

    /** Check if any adjacent same-color pairs remain (a group of 2+) */
    private hasAdjacentMatches(): boolean {
        for (let col = 0; col < COLS; col++) {
            for (let row = 0; row < ROWS; row++) {
                const block = this.grid[col]?.[row];
                if (!block) continue;

                if (col + 1 < COLS) {
                    const right = this.grid[col + 1]?.[row];
                    if (right && right.colorIndex === block.colorIndex) return true;
                }
                if (row + 1 < ROWS) {
                    const down = this.grid[col]?.[row + 1];
                    if (down && down.colorIndex === block.colorIndex) return true;
                }
            }
        }
        return false;
    }

    /** Check game-over state */
    private checkGameOver(): void {
        if (this.isProcessing) return;

        let remaining = 0;
        for (let col = 0; col < COLS; col++) {
            for (let row = 0; row < ROWS; row++) {
                if (this.grid[col]?.[row]) remaining++;
            }
        }

        const noRecoveryMove = !this.hasAdjacentMatches()
            && this.totalWildcardUses <= 0
            && this.totalShuffleUses <= 0;
        if (remaining === 0 || noRecoveryMove) {
            this.showGameOver();
        }
    }

    /** Display game-over overlay */
    private showGameOver(): void {
        this.isProcessing = true;

        const overlay = this.add.rectangle(240, 400, 480, 800, 0x000000, 0.6);
        overlay.setDepth(10);

        const gameOverText = this.add.text(240, 340, 'Game Over!', {
            fontFamily: 'Arial Black',
            fontSize: 48,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 6,
            align: 'center'
        }).setOrigin(0.5).setDepth(10);

        const finalScoreText = this.add.text(240, 410, `Final Score: ${this.score}`, {
            fontFamily: 'Arial Black',
            fontSize: 30,
            color: '#ffff44',
            stroke: '#000000',
            strokeThickness: 4,
            align: 'center'
        }).setOrigin(0.5).setDepth(10);

        const restartText = this.add.text(240, 480, 'Tap to Play Again', {
            fontFamily: 'Arial Black',
            fontSize: 24,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 4,
            align: 'center'
        }).setOrigin(0.5).setDepth(10);

        this.tweens.add({
            targets: restartText,
            alpha: 0.3,
            duration: 500,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        this.time.delayedCall(100, () => {
            this.input.once('pointerdown', () => {
                overlay.destroy();
                gameOverText.destroy();
                finalScoreText.destroy();
                restartText.destroy();
                this.restart();
            });
        });
    }

    /** Clear board and restart */
    private restart(): void {
        for (let col = 0; col < COLS; col++) {
            for (let row = 0; row < ROWS; row++) {
                const block = this.grid[col]?.[row];
                if (block) {
                    block.img.destroy();
                    block.highlight.destroy();
                    block.star.destroy();
                    block.starShadow.destroy();
                }
            }
        }

        this.score = 0;
        this.level = 1;
        this.targetScore = getLevelTargetScore(this.level);
        this.levelCompleteShown = false;
        this.shuffleUses = INITIAL_SHUFFLE_USES;
        this.wildcardMode = false;
        this.wildcardUses = INITIAL_WILDCARD_USES;
        this.updateScoreDisplay(false);
        this.updateShuffleButton();
        this.updateWildcardButton();
        this.levelText.setText('1');
        this.grid = [];
        this.isProcessing = false;

        this.generateGrid();
        this.checkGameOver();
    }

    dispose() {
        this.unsubscribeRewards?.();
        super.dispose();
    }
}
