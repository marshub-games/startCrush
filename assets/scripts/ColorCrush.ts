import { _decorator, Component, resources, SpriteFrame, AudioClip, view, ResolutionPolicy, Label, Node, Layers, UITransform, profiler, game, Game } from 'cc';
import { revisitRewards } from './RevisitRewards';
import { Scene } from './Runtime';
import { MainMenu } from './MainMenu';
import { PlayGame } from './PlayGame';
const { ccclass } = _decorator;

@ccclass('ColorCrush')
export class ColorCrush extends Component {
    private current?: Scene;
    private frames = new Map<string, SpriteFrame>();
    private clips = new Map<string, AudioClip>();
    private stopped = false;
    async start() {
        revisitRewards.start();
        game.on(Game.EVENT_SHOW, revisitRewards.refresh);
        profiler.hideStats();
        view.setDesignResolutionSize(480, 800, ResolutionPolicy.SHOW_ALL);
        const statusNode = new Node('Loading');
        statusNode.layer = Layers.Enum.UI_2D;
        statusNode.parent = this.node;
        statusNode.addComponent(UITransform);
        const status = statusNode.addComponent(Label);
        status.string = 'Loading…'; status.fontSize = 20;
        try {
            const bg = await this.load<SpriteFrame>('images/bg/spriteFrame', SpriteFrame);
            if (this.stopped) return;
            this.frames.set('background', bg);
            const loading = new Scene('Loading');
            loading.attach(this, this.frames, this.clips, () => {});
            this.current = loading;
            loading.add.image(240, 400, 'background');
            loading.add.rectangle(240, 400, 388, 32, 0, 0).setStrokeStyle(1, 0xffffff);
            const bar = loading.add.rectangle(50, 400, 4, 28, 0xffffff);
            statusNode.active = false;
            let done = 0;
            const images = [['pageBg', 'pageBg'], ['logo', 'logo'], ...['btn_shadow','btn_bg','btn_refresh','btn_wildcard','lvl_bar','btn_next', ...Array.from({length:5},(_,i)=>`block_${i}`)].map(key=>[key,key])];
            const progress = () => { if (!this.stopped) bar.width = 4 + 380 * ++done / images.length; };
            await Promise.all(images.map(async ([key, file]) => {
                this.frames.set(key, await this.load(`images/${file}/spriteFrame`, SpriteFrame)); progress();
            }));
            if (!this.stopped) {
                statusNode.destroy(); this.show('MainMenu');
                // Audio is optional: slow/unsupported decoders must not block gameplay.
                void this.loadAudio();
            }
        } catch (error) {
            console.error('Color Crush failed to load', error);
            if (!this.stopped) { this.current?.dispose(); this.current = undefined; statusNode.active = true; status.string = 'Unable to load game. Please restart.'; }
        }
    }
    private load<T>(path: string, type: any): Promise<T> {
        return new Promise((resolve, reject) => resources.load(path, type, (error, asset) => error ? reject(error) : resolve(asset as T)));
    }
    private async loadAudio() {
        const audio = ['wildcard', ...Array.from({ length: 9 }, (_, i) => `group-${i + 2}`)];
        await Promise.all(audio.map(async key => {
            try {
                const clip = await this.load<AudioClip>(`audio/${key}`, AudioClip);
                if (!this.stopped) this.clips.set(key, clip);
            } catch (error) { console.warn(`Optional audio unavailable: ${key}`, error); }
        }));
    }
    private show(key: string) {
        this.current?.dispose();
        this.current = key === 'Game' ? new PlayGame() : new MainMenu();
        this.current.attach(this, this.frames, this.clips, next => this.show(next));
        this.current.create();
    }
    onDestroy() {
        this.stopped = true;
        game.off(Game.EVENT_SHOW, revisitRewards.refresh);
        revisitRewards.stop();
        this.current?.dispose();
    }
}
