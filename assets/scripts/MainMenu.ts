import { Scene, DisplayObject } from './Runtime';
import { Mission, revisitRewards, RewardResult } from './RevisitRewards';

const W = 480;
const H = 800;
const COLORS = [0xf84848, 0x44ee44, 0x4499ff, 0xffff33, 0xee44ee];

function rand(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randFloat(min: number, max: number): number {
    return Math.random() * (max - min) + min;
}

export class MainMenu extends Scene {
    private decorBlocks: DisplayObject[] = [];
    private unsubscribeRewards?: () => void;
    private modal: DisplayObject[] = [];
    private refreshModal?: () => void;

    constructor() {
        super('MainMenu');
    }

    create(): void {
        this.cameras.main.setBackgroundColor(0x1a1a2e);

        // ── Background image ──
        const bg = this.add.image(W / 2, H / 2, 'background');
        bg.setDisplaySize(W, H);
        bg.setDepth(-1);
        bg.setAlpha(1);

        // ── Generate rounded button textures ──
        const btnW = 200;
        const btnH = 64;
        const btnR = 16;

        const shadowGfx = this.make.graphics(undefined, false);
        shadowGfx.fillStyle(0x000000, 0.3);
        shadowGfx.fillRoundedRect(0, 0, btnW, btnH, btnR);
        shadowGfx.generateTexture('btn_shadow', btnW, btnH);
        shadowGfx.destroy();

        const btnGfx = this.make.graphics(undefined, false);
        btnGfx.fillStyle(0x44ee44, 1);
        btnGfx.fillRoundedRect(0, 0, btnW, btnH, btnR);
        btnGfx.lineStyle(3, 0xffff33, 0.8);
        btnGfx.strokeRoundedRect(0, 0, btnW, btnH, btnR);
        btnGfx.generateTexture('btn_bg', btnW, btnH);
        btnGfx.destroy();

        // ── Decorative falling blocks ──
        for (let i = 0; i < 12; i++) {
            const x = rand(20, W - 20);
            const y = rand(-H, 0);
            const color = COLORS[Math.floor(Math.random() * COLORS.length)];
            const size = rand(18, 42);
            const block = this.add.rectangle(x, y, size, size, color, 0.18);
            block.setDepth(0);
            this.decorBlocks.push(block);

            // Animate falling
            this.tweens.add({
                targets: block,
                y: H + 60,
                x: x + rand(-40, 40),
                angle: rand(-90, 90),
                duration: randFloat(4000, 8000),
                repeat: -1,
                delay: randFloat(0, 3000),
                onRepeat: () => {
                    block.x = rand(20, W - 20);
                    block.y = rand(-120, -20);
                    block.setFillStyle(COLORS[Math.floor(Math.random() * COLORS.length)], 0.18);
                    block.setSize(rand(18, 42), rand(18, 42));
                }
            });
        }

        // ── Title ──
        const title = this.add.text(W / 2, 220, 'COLOR\nCRUSH', {
            fontFamily: 'Arial Black, Impact, sans-serif',
            fontSize: 72,
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 8,
            align: 'center',
            lineSpacing: 8
        }).setOrigin(0.5).setDepth(1);

        // Subtle title float animation
        this.tweens.add({
            targets: title,
            y: title.y - 8,
            duration: 1500,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.easeInOut'
        });

        // ── Colored underline bars ──
        const barY = 310;
        const barW = 60;
        const barGap = 6;
        const totalW = COLORS.length * barW + (COLORS.length - 1) * barGap;
        let barX = (W - totalW) / 2 + barW / 2;
        for (let i = 0; i < COLORS.length; i++) {
            const bar = this.add.rectangle(barX, barY, barW, 6, COLORS[i]);
            bar.setDepth(1);
            // Staggered slide-in
            bar.setScale(0, 1);
            this.tweens.add({
                targets: bar,
                scaleX: 1,
                duration: 300,
                delay: 400 + i * 80,
                ease: 'Back.easeOut'
            });
            barX += barW + barGap;
        }

        // ── Tagline ──
        const tagline = this.add.text(W / 2, 350, 'Tap matching colors\nto clear the board!', {
            fontFamily: 'Arial, sans-serif',
            fontSize: 20,
            color: '#aaaaaa',
            stroke: '#000000',
            strokeThickness: 3,
            align: 'center',
            lineSpacing: 4
        }).setOrigin(0.5).setDepth(1).setAlpha(0);

        this.tweens.add({
            targets: tagline,
            alpha: 1,
            y: 355,
            duration: 400,
            delay: 900
        });

        // ── PLAY button ──
        const btnY = 540;

        // Button shadow (rounded image)
        const btnShadow = this.add.image(W / 2 + 4, btnY + 5, 'btn_shadow');
        btnShadow.setDepth(0.5);
        btnShadow.setScale(0);

        // Button background (rounded image with yellow border baked in)
        const btnBg = this.add.image(W / 2, btnY, 'btn_bg');
        btnBg.setDepth(1);
        btnBg.setInteractive({ cursor: 'pointer' });
        btnBg.setScale(0);

        const btnText = this.add.text(W / 2, btnY, 'PLAY', {
            fontFamily: 'Georgia, "Times New Roman", serif',
            fontSize: 36,
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 5,
            align: 'center'
        }).setOrigin(0.5).setDepth(2).setScale(0);

        // Button entrance animation
        this.tweens.add({
            targets: [btnShadow, btnBg, btnText],
            scaleX: 1,
            scaleY: 1,
            duration: 500,
            delay: 600,
            ease: 'Back.easeOut'
        });

        // Button hover / press effects
        btnBg.on('pointerover', () => {
            this.tweens.add({ targets: [btnShadow, btnBg, btnText], scaleX: 1.08, scaleY: 1.08, duration: 120, ease: 'Quad.easeOut' });
        });
        btnBg.on('pointerout', () => {
            this.tweens.add({ targets: [btnShadow, btnBg, btnText], scaleX: 1, scaleY: 1, duration: 120, ease: 'Quad.easeOut' });
        });

        const startGame = () => {
            if (this.modal.length) return;
            // Quick press animation then transition
            this.tweens.add({
                targets: [btnShadow, btnBg, btnText],
                scaleX: 0.9,
                scaleY: 0.9,
                duration: 80,
                yoyo: true,
                onComplete: () => {
                    this.scene.start('Game');
                }
            });
        };

        btnBg.on('pointerup', startGame);
        btnText.setInteractive({ cursor: 'pointer' });
        btnText.on('pointerup', startGame);

        this.createRewards();

        // ── Footer ──
        this.add.text(W / 2, H - 30, '© 2026 Color Crush', {
            fontFamily: 'Arial, sans-serif',
            fontSize: 12,
            color: '#555555',
            align: 'center'
        }).setOrigin(0.5).setDepth(1);
    }

    private createRewards() {
        const kinds = (['shortcut', 'sidebar'] as Mission[]).filter(kind => revisitRewards.supported(kind));
        if (!kinds.length) return;
        const updates: Array<() => void> = [];
        kinds.forEach((kind, index) => {
            const x = kinds.length === 1 ? 240 : 130 + index * 220;
            const card = this.add.rectangle(x, 652, 204, 112, 0x172742).setStrokeStyle(2, 0x77caff)
                .setDepth(3).setInteractive();
            // Simple drawn phone / sidebar icons remain legible without emoji fonts.
            this.add.rectangle(x - 70, 629, 22, 30, 0x172742).setStrokeStyle(2, 0xffffff).setDepth(4);
            this.add.text(x - 70, 629, kind === 'shortcut' ? '+' : '≡', {
                fontSize: 22, color: '#ffffff', align: 'center',
            }).setOrigin(.5).setDepth(5);
            this.add.text(x + 16, 629, kind === 'shortcut' ? 'Add Home' : 'Sidebar', {
                fontSize: 22, color: '#ffffff', fontStyle: 'bold',
            }).setOrigin(.5).setDepth(4);
            const state = this.add.text(x, 663, '', { fontSize: 17, color: '#fff076' }).setOrigin(.5).setDepth(4);
            this.add.text(x, 687, '+1 Shuffle  +1 Wildcard', {
                fontSize: 15, color: '#ffffff',
            }).setOrigin(.5).setDepth(4);
            const dot = this.add.rectangle(x + 88, 606, 10, 10, 0xff505f).setDepth(5);
            updates.push(() => {
                const claimed = revisitRewards.claimed(kind);
                state.setText(claimed ? 'Claimed' : 'One-time reward');
                dot.setAlpha(claimed ? 0 : 1);
            });
            card.on('pointerdown', () => card.setFillStyle(0x294667));
            card.on('pointercancel', () => card.setFillStyle(0x172742));
            card.on('pointerup', () => { card.setFillStyle(0x172742); this.openReward(kind); });
        });
        const bank = this.add.text(240, 730, '', { fontSize: 16, color: '#ffffff' }).setOrigin(.5).setDepth(3);
        const refresh = () => {
            updates.forEach(update => update());
            bank.setText(`Bonus tools: ${revisitRewards.balance('shuffle')} Shuffle / ${revisitRewards.balance('wildcard')} Wildcard`);
            this.refreshModal?.();
        };
        this.unsubscribeRewards = revisitRewards.subscribe(refresh);
        refresh();
        revisitRewards.refresh();
    }

    private closeReward() {
        this.refreshModal = undefined;
        this.modal.forEach(object => object.destroy());
        this.modal = [];
    }

    private openReward(kind: Mission) {
        if (this.modal.length) return;
        const keep = (object: DisplayObject) => { this.modal.push(object); return object; };
        keep(this.add.rectangle(240, 400, 480, 800, 0x000000, .72).setDepth(20).setInteractive())
            .on('pointerup', () => {});
        keep(this.add.rectangle(240, 400, 432, 480, 0x172742).setStrokeStyle(2, 0x77caff).setDepth(21));
        const text = (y: number, value: string, size = 20, color = '#ffffff') => keep(this.add.text(240, y, value,
            { fontSize: size, color, align: 'center', lineSpacing: 6 }).setOrigin(.5).setDepth(22));
        text(207, kind === 'shortcut' ? 'Add to Home Screen' : 'Revisit from Sidebar', 26);
        text(255, 'ONE-TIME REWARD', 16, '#fff076');
        text(291, '+1 Shuffle   +1 Wildcard', 23, '#fff076');
        text(365, kind === 'shortcut'
            ? '1. Tap Add now and follow the steps.\n2. Open Color Crush from the new icon.\n3. Your reward is saved automatically.'
            : '1. Tap Get started.\n2. Open Color Crush from your\nTikTok profile sidebar.\n3. Your reward is saved automatically.', 18);
        const status = text(445, 'Complete the steps to receive your tools.', 16, '#ffffff');
        let busy = false;
        const action = keep(this.add.rectangle(240, 506, 360, 56, 0x44ee44).setDepth(22).setInteractive());
        const actionLabel = text(506, kind === 'shortcut' ? 'Add now' : 'Get started', 22, '#102319').setDepth(23);
        const check = keep(this.add.rectangle(240, 579, 224, 48, 0x294667).setDepth(22).setInteractive());
        const checkLabel = text(579, 'Check reward', 19).setDepth(23);
        const close = keep(this.add.rectangle(418, 180, 48, 48, 0x294667).setDepth(23).setInteractive());
        keep(this.add.text(418, 180, '×', { fontSize: 28, color: '#ffffff' }).setOrigin(.5).setDepth(24));
        close.on('pointerup', () => this.closeReward());
        const refresh = () => {
            const claimed = revisitRewards.claimed(kind);
            if (claimed) {
                status.setText('Reward claimed. Your bonus tools are saved.');
                actionLabel.setText('Claimed'); checkLabel.setText('Claimed');
            }
            for (const button of [action, check]) {
                button.setAlpha(claimed || busy ? .45 : 1);
                if (claimed || busy) button.disableInteractive(); else button.setInteractive();
            }
        };
        this.refreshModal = refresh;
        const run = async (begin: boolean) => {
            if (busy || revisitRewards.claimed(kind)) return;
            busy = true; status.setText(begin ? 'Opening TikTok…' : 'Checking reward…'); refresh();
            const result: RewardResult = await (begin ? revisitRewards.begin(kind) : revisitRewards.check(kind));
            if (!status.alive) return;
            busy = false;
            status.setText(result === 'error' ? 'Could not verify. Please try again.'
                : result === 'unavailable' ? 'This feature is unavailable on this device.'
                : result === 'waiting' ? 'Not completed yet. Follow the steps above.' : '');
            refresh();
        };
        action.on('pointerup', () => { void run(true); });
        check.on('pointerup', () => { void run(false); });
        refresh();
    }

    dispose() {
        this.unsubscribeRewards?.();
        this.closeReward();
        super.dispose();
    }
}
