/** Small native Cocos presentation layer. Coordinates and durations retain the
 * original 480x800 design; no Phaser or DOM renderer is shipped. */
import { Node, Component, UITransform, UIOpacity, Graphics, Color, Sprite,
    SpriteFrame, Label, Layers, tween, Tween, input, Input, AudioClip, AudioSource, Mask, EventTouch } from 'cc';

export type TextStyle = { fontFamily?: string; fontSize?: number; fontStyle?: string;
    color?: string; stroke?: string; strokeThickness?: number; align?: string; lineSpacing?: number };
type Shape = { w: number; h: number; r: number; color: number; alpha: number;
    stroke?: number; strokeColor?: number; strokeAlpha?: number; points?: number; inner?: number; outer?: number };
const color = (n: number, a = 1) => new Color(n >>> 16 & 255, n >>> 8 & 255, n & 255, Math.round(a * 255));
const hex = (s = '#ffffff') => parseInt(s.replace('#', ''), 16);

export class DisplayObject {
    readonly node: Node;
    readonly ui: UITransform;
    readonly opacity: UIOpacity;
    depth = 0;
    alive = true;
    private px = 0; private py = 0;
    private sx = 1; private sy = 1;
    private ox = .5; private oy = .5;
    private shape?: Shape; private gfx?: Graphics; private sprite?: Sprite; private label?: Label;
    private enabled = false;
    private tint = 0xffffff;
    constructor(readonly scene: Scene, x: number, y: number, shape?: Shape, frame?: SpriteFrame, text?: string, style: TextStyle = {}) {
        this.node = new Node(text ?? 'Graphic');
        this.node.layer = Layers.Enum.UI_2D;
        this.node.parent = scene.root;
        this.ui = this.node.addComponent(UITransform);
        this.opacity = this.node.addComponent(UIOpacity);
        scene.objects.push(this);
        if (shape) { this.shape = { ...shape }; this.gfx = this.node.addComponent(Graphics); this.setSize(shape.w, shape.h); }
        if (frame) {
            this.sprite = this.node.addComponent(Sprite);
            this.sprite.spriteFrame = frame;
            this.sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            this.ui.setContentSize(frame.originalSize);
        }
        if (text !== undefined) {
            this.label = this.node.addComponent(Label);
            const l = this.label;
            l.fontFamily = style.fontFamily?.split(',')[0].trim() || 'Arial';
            l.fontSize = style.fontSize || 16;
            l.lineHeight = l.fontSize * 1.2 + (style.lineSpacing || 0);
            l.isBold = style.fontStyle === 'bold';
            l.color = color(hex(style.color));
            l.enableWrapText = false;
            l.overflow = Label.Overflow.NONE;
            l.horizontalAlign = style.align === 'right' ? Label.HorizontalAlign.RIGHT : style.align === 'center' ? Label.HorizontalAlign.CENTER : Label.HorizontalAlign.LEFT;
            if (style.strokeThickness) {
                l.enableOutline = true;
                l.outlineColor = color(hex(style.stroke));
                // Canvas strokeText is centred on the edge; Cocos outlineWidth extends outward.
                l.outlineWidth = style.strokeThickness / 2;
            }
            l.string = text;
            l.updateRenderData(true);
            this.setOrigin(0, 0);
        }
        this.x = x; this.y = y;
        scene.sort();
    }
    get x() { return this.px; } set x(v: number) { this.px = v; this.position(); }
    get y() { return this.py; } set y(v: number) { this.py = v; this.position(); }
    private position() { this.node.setPosition(this.px - 240, 400 - this.py); }
    get alpha() { return this.opacity.opacity / 255; } set alpha(v: number) { this.opacity.opacity = Math.max(0, Math.min(255, v * 255)); }
    get scaleX() { return this.sx; } set scaleX(v: number) { this.sx = v; this.node.setScale(v, this.sy, 1); }
    get scaleY() { return this.sy; } set scaleY(v: number) { this.sy = v; this.node.setScale(this.sx, v, 1); }
    get angle() { return -this.node.angle; } set angle(v: number) { this.node.angle = -v; }
    get width() { return this.ui.width; } set width(v: number) { this.setSize(v, this.ui.height); }
    setDepth(v: number) { this.depth = v; this.scene.sort(); return this; }
    setOrigin(x: number, y = x) { this.ox = x; this.oy = y; this.ui.setAnchorPoint(x, 1 - y); this.draw(); return this; }
    setAlpha(v: number) { this.alpha = v; return this; }
    setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; }
    setAngle(v: number) { this.angle = v; return this; }
    setSize(w: number, h: number) { this.ui.setContentSize(w, h); if (this.shape) { this.shape.w = w; this.shape.h = h; } this.draw(); return this; }
    setDisplaySize(w: number, h: number) { return this.setSize(w, h); }
    setFillStyle(c: number, a = 1) { if (this.shape) { this.shape.color = c; this.shape.alpha = a; this.draw(); } return this; }
    setStrokeStyle(w: number, c: number, a = 1) { if (this.shape) { Object.assign(this.shape, { stroke: w, strokeColor: c, strokeAlpha: a }); this.draw(); } return this; }
    setTint(c: number) { this.tint = c; if (this.sprite) this.sprite.color = color(c); this.draw(); return this; }
    clearTint() { return this.setTint(0xffffff); }
    setText(s: string) { if (this.label) { this.label.string = s; this.label.updateRenderData(true); } return this; }
    setInteractive(_options?: unknown) { this.enabled = true; return this; }
    disableInteractive() { this.enabled = false; return this; }
    on(event: string, fn: () => void) {
        if (event === 'pointerup') {
            let touchId: number | undefined;
            this.node.on(Node.EventType.TOUCH_START, (event: EventTouch) => {
                if (this.enabled && this.alive) touchId = event.getID();
            });
            this.node.on(Node.EventType.TOUCH_CANCEL, () => { touchId = undefined; });
            this.node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
                const clicked = touchId !== undefined && touchId === event.getID();
                touchId = undefined;
                if (clicked && this.enabled && this.alive && this.ui.hitTest(event.getLocation())) fn();
            });
            return this;
        }
        const name = event === 'pointerdown' ? Node.EventType.TOUCH_START
            : event === 'pointercancel' ? Node.EventType.TOUCH_CANCEL
            : event === 'pointerover' ? Node.EventType.MOUSE_ENTER : Node.EventType.MOUSE_LEAVE;
        this.node.on(name, () => { if (this.enabled && this.alive) fn(); });
        return this;
    }
    destroy() {
        if (!this.alive) return;
        this.alive = false;
        Tween.stopAllByTarget(this);
        this.node.active = false;
        this.node.destroy();
        const index = this.scene.objects.indexOf(this);
        if (index >= 0) this.scene.objects.splice(index, 1);
    }
    private draw() {
        if (!this.gfx || !this.shape) return;
        const g = this.gfx, s = this.shape;
        g.clear();
        const base = color(s.color, s.alpha), tint = color(this.tint);
        base.r *= tint.r / 255; base.g *= tint.g / 255; base.b *= tint.b / 255;
        g.fillColor = base;
        const x = -s.w * this.ox, y = -s.h * (1 - this.oy);
        const path = () => {
            if (s.points) {
                for (let i = 0; i < s.points * 2; i++) {
                    const a = Math.PI / 2 - i * Math.PI / s.points;
                    const r = i % 2 ? s.inner! : s.outer!;
                    const px = Math.cos(a) * r, py = Math.sin(a) * r;
                    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
                }
                g.close();
            } else if (s.r) g.roundRect(x, y, s.w, s.h, s.r);
            else g.rect(x, y, s.w, s.h);
        };
        path(); g.fill();
        if (s.stroke) { g.lineWidth = s.stroke; g.strokeColor = color(s.strokeColor!, s.strokeAlpha); path(); g.stroke(); }
    }
}

class TextureBuilder {
    private shape: Shape = { w: 1, h: 1, r: 0, color: 0xffffff, alpha: 1 };
    constructor(private scene: Scene) {}
    fillStyle(c: number, a: number) { this.shape.color = c; this.shape.alpha = a; return this; }
    fillRoundedRect(_x: number, _y: number, w: number, h: number, r: number) { Object.assign(this.shape, { w, h, r }); return this; }
    lineStyle(w: number, c: number, a: number) { Object.assign(this.shape, { stroke: w, strokeColor: c, strokeAlpha: a }); return this; }
    strokeRoundedRect(..._args: number[]) { return this; }
    generateTexture(key: string, w: number, h: number) {
        // Exact original raster assets take precedence over procedural fallbacks.
        if (!this.scene.frames.has(key)) this.scene.shapes.set(key, { ...this.shape, w, h });
    }
    destroy() {}
}
type TweenConfig = { targets: DisplayObject | DisplayObject[]; duration: number; delay?: number;
    ease?: string; yoyo?: boolean; repeat?: number; onComplete?: () => void; onRepeat?: () => void;
    x?: number; y?: number; alpha?: number; scaleX?: number; scaleY?: number; angle?: number };
const eases: Record<string, string> = { 'Quad.easeIn': 'quadIn', 'Quad.easeOut': 'quadOut', 'Quad.easeInOut': 'quadInOut', 'Sine.easeInOut': 'sineInOut', 'Back.easeOut': 'backOut', 'Back.easeIn': 'backIn' };

export class Scene {
    root!: Node; host!: Component;
    objects: DisplayObject[] = [];
    shapes = new Map<string, Shape>();
    frames = new Map<string, SpriteFrame>();
    clips = new Map<string, AudioClip>();
    private disposed = false;
    private inputHandlers: Array<() => void> = [];
    private timers: Array<() => void> = [];
    private audio!: AudioSource;
    constructor(readonly key: string) {}
    attach(host: Component, frames: Map<string, SpriteFrame>, clips: Map<string, AudioClip>, switchScene: (key: string) => void) {
        this.host = host; this.frames = frames; this.clips = clips;
        this.root = new Node(this.key); this.root.layer = Layers.Enum.UI_2D; this.root.parent = host.node;
        this.root.addComponent(UITransform).setContentSize(480, 800);
        this.root.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
        this.audio = this.root.addComponent(AudioSource);
        this.scene.start = switchScene;
    }
    sort() { this.objects.sort((a, b) => a.depth - b.depth); this.objects.forEach((o, i) => o.node.setSiblingIndex(i)); }
    create() {}
    scene = { start: (_key: string) => {} };
    cameras = { main: { setBackgroundColor: (c: number) => this.add.rectangle(240, 400, 480, 800, c).setDepth(-100) } };
    add = {
        rectangle: (x: number, y: number, w: number, h: number, c = 0xffffff, a = 1) => new DisplayObject(this, x, y, { w, h, r: 0, color: c, alpha: a }),
        image: (x: number, y: number, key: string) => {
            if (!this.shapes.has(key) && !this.frames.has(key)) throw new Error(`Missing image: ${key}`);
            return new DisplayObject(this, x, y, this.shapes.get(key), this.frames.get(key));
        },
        text: (x: number, y: number, s: string, style: TextStyle) => new DisplayObject(this, x, y, undefined, undefined, s, style),
        star: (x: number, y: number, points: number, inner: number, outer: number, c: number, a: number) => new DisplayObject(this, x, y, { w: outer * 2, h: outer * 2, r: 0, color: c, alpha: a, points, inner, outer }),
    };
    make = { graphics: (..._args: unknown[]) => new TextureBuilder(this) };
    tweens = {
        killTweensOf: (target: DisplayObject) => Tween.stopAllByTarget(target),
        add: (config: TweenConfig) => {
            const targets = Array.isArray(config.targets) ? config.targets : [config.targets];
            const keys = ['x', 'y', 'alpha', 'scaleX', 'scaleY', 'angle'] as const;
            let pending = targets.length;
            for (const target of targets) {
                const end: Record<string, number> = {}, initial: Record<string, number> = {};
                for (const key of keys) if (config[key] !== undefined) { end[key] = config[key]!; initial[key] = target[key]; }
                const options = { easing: (eases[config.ease || ''] || 'linear') as 'linear' };
                let cycle = tween(target).to(config.duration / 1000, end, options);
                if (config.yoyo) cycle = cycle.to(config.duration / 1000, initial, options);
                if (config.repeat) cycle.call(() => {
                    if (!config.yoyo) Object.assign(target, initial);
                    if (target === targets[0]) config.onRepeat?.();
                });
                let animation = tween(target).delay((config.delay || 0) / 1000);
                if (config.repeat === -1) animation = animation.repeatForever(cycle);
                else if (config.repeat) animation = animation.repeat(config.repeat + 1, cycle);
                else animation = animation.then(cycle);
                animation.call(() => { if (--pending === 0 && !this.disposed) config.onComplete?.(); }).start();
            }
        },
    };
    time = { delayedCall: (ms: number, fn: () => void) => {
        const cb = () => { this.timers = this.timers.filter(t => t !== cb); if (!this.disposed) fn(); };
        this.timers.push(cb); this.host.scheduleOnce(cb, ms / 1000);
    } };
    input = { once: (_event: string, fn: () => void) => {
        const cb = () => { this.inputHandlers = this.inputHandlers.filter(h => h !== cb); if (!this.disposed) fn(); };
        this.inputHandlers.push(cb); input.once(Input.EventType.TOUCH_START, cb);
    } };
    playChime(size: number, wildcard: boolean) {
        const clip = this.clips.get(wildcard ? 'wildcard' : `group-${Math.min(10, size)}`);
        if (clip) this.audio.playOneShot(clip, 1);
    }
    dispose() {
        this.disposed = true;
        for (const cb of this.timers) this.host.unschedule(cb);
        for (const cb of this.inputHandlers) input.off(Input.EventType.TOUCH_START, cb);
        for (const object of [...this.objects]) object.destroy();
        this.root.destroy();
    }
}
