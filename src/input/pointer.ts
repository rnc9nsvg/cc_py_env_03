import { CONFIG } from '../config';
import type { Target } from '../view/targets';

/**
 * タップ2回で、選んでいる物をそこに置くか：入る段・置き場・重ねる所・クローゼットの棒・ゴミ箱をタップしたとき。
 * そこに物があっても、選び直しにしない（段の中の本をタップしても差し込みになる。重ねたお皿をタップしても、その上に重なる。
 * かけてある洋服をタップしても、そこにかかる）
 */
export function placesOnTap(t: Target): boolean {
  return (t.kind === 'level' || t.kind === 'spot' || t.kind === 'stack' || t.kind === 'rail' || t.kind === 'bin') && t.ok;
}

/** 操作の受け取り側（main.ts）。状態の変更と描画はそっちでやる */
export interface PointerHost {
  enabled(): boolean;
  selected(): string | null;
  select(id: string | null): void;
  /** タップした物が広げてある服なら、たたむ（たためたら true。選ぶのはしない） */
  fold(id: string): boolean;
  /** SVG の座標 X, Y が乱れた布団の上なら、整える（整えたら true。tol は SVG の単位） */
  makeBed(X: number, Y: number, tol: number): boolean;
  /**
   * SVG の座標 X, Y でつかめる物（tol は SVG の単位。物からこれだけ外れていてもつかむ）。
   * floorTol（SVG の単位）の近さに手前の床の物があれば、しまってある物より床の物を先にする
   */
  pickAt(X: number, Y: number, tol: number, floorTol: number): string | null;
  /** id の物を SVG の座標 X, Y で離したら、どこに行くか（snap は SVG の単位） */
  targetAt(id: string, X: number, Y: number, snap: number): Target;
  /** ドラッグ中（描き直す）。X, Y は指（カーソル）の位置、lift は物を浮かせて描く高さ（どれも SVG の単位） */
  dragMove(id: string, X: number, Y: number, lift: number, target: Target): void;
  /** ドラッグをやめた（描き直す） */
  dragEnd(): void;
  /** 置く。from は、離したときに物が描かれていた所（SVG の座標。タップで置いたときは null） */
  drop(id: string, target: Target, from: { X: number; Y: number } | null): void;
  /**
   * 運んでいる物が、部屋の外（部屋ボタン）で受け取れる所の上にあるか。points は画面の位置（指の位置と、指で運んでいるときは浮かせた物の位置）。
   * release を渡すと、そこで離した：受け取ったら true（そのときは drop を呼ばない）。release は、離したときに物が描かれていた所（SVG の座標）
   */
  outside(id: string, points: readonly { x: number; y: number }[], release: { X: number; Y: number } | null): boolean;
  /**
   * SVG の座標 X, Y が、来ている猫・鳥の絵の上（tol は SVG の単位。絵からこれだけ外れていても上とみなす）なら true。
   * そのとき、猫をなでる・鳥をおどろかせて、帰らせる（もう帰っている途中なら、そのまま）。物をつかむより先
   */
  shoo(X: number, Y: number, tol: number): boolean;
  /** SVG の座標 X, Y から r（SVG の単位）以内に、水たまり（こぼれた水・しょうゆ）があるか。あれば、なぞると拭ける */
  spillAt(X: number, Y: number, r: number): boolean;
  /** SVG の座標の線分 (X0, Y0)-(X1, Y1) から r（SVG の単位）以内の水たまりを拭く（なぞった所） */
  wipe(X0: number, Y0: number, X1: number, Y1: number, r: number): void;
  /** 部屋を、画面の px で (dx, dy) だけ動かす（指と同じ向きに動いて見える） */
  panBy(dx: number, dy: number): void;
  /** 画面の点 (clientX, clientY) を中心に factor 倍に拡大する */
  zoomBy(factor: number, clientX: number, clientY: number): void;
}

/** main.ts から使う */
export interface PointerControl {
  /** 部屋が動いた（拡大・移動）あとに、ドラッグ中の物の置き場を計算し直す */
  refresh(): void;
  /** ドラッグ中なら、物が描かれている画面の位置（指で運んでいるときは、浮かせた物の位置） */
  dragClient(): { x: number; y: number } | null;
  /** つまんでいる途中・2本指の途中をやめる（部屋を移るとき。運んでいた物はどこにも置かない） */
  cancel(): void;
}

interface Press {
  /** つかんだ物（null なら何もない所。なぞると部屋が動く） */
  id: string | null;
  pointerId: number;
  touch: boolean;
  sx: number;
  sy: number;
  /** いちばん最近の指の位置（画面の px） */
  lx: number;
  ly: number;
  moving: boolean;
  /** 水たまりの上で押した（物にじかに触れていない）。なぞると、物を運んだり部屋を動かしたりしないで、水たまりを拭く */
  wipe?: boolean;
  /** 来ている猫・鳥にさわった（タップにはしない。なぞると部屋が動く） */
  shooed?: boolean;
}

/** 画面の座標 → SVG の座標。scale は「画面の1px が SVG の何単位か」 */
function toSvg(svg: SVGSVGElement, clientX: number, clientY: number): { X: number; Y: number; scale: number } {
  const m = svg.getScreenCTM();
  if (!m) return { X: 0, Y: 0, scale: 1 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { X: p.x, Y: p.y, scale: 1 / m.a };
}

/**
 * ドラッグ＆ドロップと、タップ2回（物をタップで選ぶ → 置きたい場所をタップ）の両方を受け取る。
 * 広げてある服をタップしたときは、選ばずにたたむ。
 * 水たまり（こぼれた水・しょうゆ）の上でなぞると、拭く（物にじかに触れていれば、物のほうを運ぶ）。
 * 来ている猫・鳥にさわると、帰らせる（物より先。選んでいる物はそのまま）。
 * 部屋の拡大・移動も：2本指でピンチ、何もない所をなぞる、マウスのホイール
 */
export function installPointer(svg: SVGSVGElement, host: PointerHost): PointerControl {
  const F = CONFIG.feel;
  let press: Press | null = null;
  /** 画面に触れている指（とマウス）の位置 */
  const pts = new Map<number, { x: number; y: number }>();
  /** 2本指で拡大・縮小しているとき。d は2本の指のあいだの長さ、mx, my は真ん中（画面の px） */
  let pinch: { a: number; b: number; d: number; mx: number; my: number } | null = null;

  const liftPx = (touch: boolean) => (touch ? F.dragLiftTouchPx : F.dragLiftPx);

  /** 指（カーソル）が画面の (cx, cy) にあるとき、運んでいる物がどこに行くか。指のときは、浮かせた物の位置で決める */
  const where = (cx: number, cy: number, touch: boolean, id: string) => {
    const p = toSvg(svg, cx, cy);
    const lift = liftPx(touch) * p.scale;
    const Yt = touch ? p.Y - lift : p.Y;
    return { X: p.X, Y: p.Y, lift, Yt, target: host.targetAt(id, p.X, Yt, F.snapPx * p.scale) };
  };

  const dragging = () => (press && press.moving && press.id && !press.wipe ? press : null);
  /** 水たまりを拭いている途中 */
  const wiping = () => !!(press && press.moving && press.wipe);

  /** 部屋の外（部屋ボタン）で受け取るかを見る画面の位置：指（カーソル）の位置と、指で運んでいるときは浮かせた物の位置 */
  const outPoints = (cx: number, cy: number, touch: boolean) => (touch ? [{ x: cx, y: cy }, { x: cx, y: cy - liftPx(true) }] : [{ x: cx, y: cy }]);

  const refresh = () => {
    const p = dragging();
    if (!p || !p.id) return;
    const w = where(p.lx, p.ly, p.touch, p.id);
    host.dragMove(p.id, w.X, w.Y, w.lift, w.target);
  };

  const startPinch = (a: number, b: number) => {
    const A = pts.get(a);
    const B = pts.get(b);
    if (!A || !B) return;
    pinch = { a, b, d: Math.hypot(A.x - B.x, A.y - B.y), mx: (A.x + B.x) / 2, my: (A.y + B.y) / 2 };
  };

  const movePinch = () => {
    if (!pinch) return;
    const A = pts.get(pinch.a);
    const B = pts.get(pinch.b);
    if (!A || !B) return;
    const d = Math.hypot(A.x - B.x, A.y - B.y);
    const mx = (A.x + B.x) / 2;
    const my = (A.y + B.y) / 2;
    // 前の真ん中を中心に拡大してから、真ん中が動いた分だけ動かす
    if (pinch.d > 10 && d > 10) host.zoomBy(d / pinch.d, pinch.mx, pinch.my);
    host.panBy(mx - pinch.mx, my - pinch.my);
    pinch = { ...pinch, d, mx, my };
  };

  svg.addEventListener('pointerdown', (e) => {
    if (!host.enabled() || e.button > 0) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svg.setPointerCapture(e.pointerId);
    e.preventDefault();
    if (pinch) return;
    if (press && e.pointerType === 'touch' && pts.size === 2) {
      // 2本目の指：物を運んでいる・拭いている途中でなければ、2本指の拡大・縮小にする（途中なら、2本目の指は使わない）
      if (dragging() || wiping()) return;
      const first = press.pointerId;
      press = null;
      startPinch(first, e.pointerId);
      return;
    }
    if (press) return;
    const p = toSvg(svg, e.clientX, e.clientY);
    // 来ている猫・鳥にさわったら、帰らせる（押したときに。動いているので、離すまで待たない）。物はつかまない
    if (host.shoo(p.X, p.Y, F.shooPx * p.scale)) {
      press = { id: null, pointerId: e.pointerId, touch: e.pointerType === 'touch', sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moving: false, shooed: true };
      return;
    }
    // 絵の重なりではなく、物の位置から計算してつかむ（棚の本のように、見えている部分が細い物もつかめるように）
    const id = host.pickAt(p.X, p.Y, F.pickPx * p.scale, F.floorFirstPx * p.scale);
    // 水たまりの上で、物にじかに触れていなければ、なぞると拭く（物の近くでも。タップなら、今までどおり）
    const wipe = host.spillAt(p.X, p.Y, CONFIG.spill.wipePx * 0.5 * p.scale) && host.pickAt(p.X, p.Y, 0, 0) === null;
    press = { id, pointerId: e.pointerId, touch: e.pointerType === 'touch', sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moving: false, ...(wipe ? { wipe } : {}) };
  });

  svg.addEventListener('pointermove', (e) => {
    const q = pts.get(e.pointerId);
    if (!q) return;
    q.x = e.clientX;
    q.y = e.clientY;
    if (pinch) {
      if (e.pointerId === pinch.a || e.pointerId === pinch.b) movePinch();
      return;
    }
    if (!press || e.pointerId !== press.pointerId) return;
    if (!press.moving) {
      if (Math.hypot(e.clientX - press.sx, e.clientY - press.sy) < F.dragStartPx) return;
      press.moving = true;
      // 物を運びはじめたら、タップで選んでいた物はやめる（何もない所をなぞって部屋を動かすとき・水たまりを拭くときは、選んだまま）
      if (press.id && !press.wipe) host.select(null);
    }
    const dx = e.clientX - press.lx;
    const dy = e.clientY - press.ly;
    // 水たまりを拭く：前の指の位置から今の位置までをなぞった所（はじめは、押した所から）
    if (press.wipe) {
      const a = toSvg(svg, press.lx, press.ly);
      const b = toSvg(svg, e.clientX, e.clientY);
      press.lx = e.clientX;
      press.ly = e.clientY;
      host.wipe(a.X, a.Y, b.X, b.Y, CONFIG.spill.wipePx * b.scale);
      return;
    }
    press.lx = e.clientX;
    press.ly = e.clientY;
    if (press.id) {
      const w = where(e.clientX, e.clientY, press.touch, press.id);
      host.dragMove(press.id, w.X, w.Y, w.lift, w.target);
      host.outside(press.id, outPoints(e.clientX, e.clientY, press.touch), null);
    } else host.panBy(dx, dy);
  });

  const finish = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
    if (pinch) {
      if (e.pointerId !== pinch.a && e.pointerId !== pinch.b) return;
      // 片方の指を離したら、残った指でそのまま部屋を動かせる（タップにはしない）
      const rest = e.pointerId === pinch.a ? pinch.b : pinch.a;
      pinch = null;
      const r = pts.get(rest);
      if (r) press = { id: null, pointerId: rest, touch: true, sx: r.x, sy: r.y, lx: r.x, ly: r.y, moving: true };
      return;
    }
    if (!press || e.pointerId !== press.pointerId) return;
    const p = press;
    press = null;
    if (p.moving) {
      if (!p.id || p.wipe) return;
      host.dragEnd();
      if (e.type === 'pointerup') {
        const w = where(e.clientX, e.clientY, p.touch, p.id);
        // 部屋ボタンの上で離したら、そっちで受け取る（よその部屋の物を、持ち主の部屋に戻す）
        if (host.outside(p.id, outPoints(e.clientX, e.clientY, p.touch), { X: w.X, Y: w.Y - w.lift })) return;
        host.drop(p.id, w.target, { X: w.X, Y: w.Y - w.lift });
      }
      return;
    }
    if (e.type === 'pointerup' && !p.shooed) tap(p.id, e);
  };
  svg.addEventListener('pointerup', finish);
  svg.addEventListener('pointercancel', finish);

  // マウスのホイール（トラックパッドのピンチも、ctrlKey つきのホイールで来る）で拡大・縮小
  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (pinch) return;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const k = e.ctrlKey ? CONFIG.view.wheelZoom * 6 : CONFIG.view.wheelZoom;
      host.zoomBy(Math.exp(-dy * k), e.clientX, e.clientY);
      refresh();
    },
    { passive: false },
  );
  // iPhone の Safari：部屋の上でのピンチで、ページ全体が拡大されないように
  svg.addEventListener('gesturestart', (e) => e.preventDefault());

  /** タップした所が乱れた布団なら整える。exact なら、布団にじかに触れたときだけ（近さの余裕なし） */
  const smooth = (e: PointerEvent, exact = false) => {
    const p = toSvg(svg, e.clientX, e.clientY);
    return host.makeBed(p.X, p.Y, exact ? 0 : F.pickPx * p.scale);
  };
  /** 物にじかに触れていない（近くの物をつかむ）タップか */
  const offItem = (e: PointerEvent) => {
    const p = toSvg(svg, e.clientX, e.clientY);
    return host.pickAt(p.X, p.Y, 0, 0) === null;
  };

  /**
   * タップ：広げてある服ならたたむ。乱れた布団なら整える。ほかの物は、選ぶ → 置きたい場所をタップ。
   * 布団の上のぬいぐるみ・枕の近くでも、物にじかに触れていなくて布団にじかに触れていれば、布団を整える
   */
  const tap = (itemId: string | null, e: PointerEvent) => {
    if (itemId && host.fold(itemId)) return;
    const near = itemId !== null && offItem(e);
    const sel = host.selected();
    if (!sel) {
      if (!itemId) smooth(e);
      else if (!(near && smooth(e, true))) host.select(itemId);
      return;
    }
    if (itemId === sel) {
      host.select(null);
      return;
    }
    const t = where(e.clientX, e.clientY, false, sel).target;
    // 入る段・置き場・重ねる所・ゴミ箱をタップしたら、そこに置く
    if (placesOnTap(t)) {
      host.drop(sel, t, null);
      return;
    }
    // ほかの物をタップしたら、そっちを選び直す
    if (itemId && !near) {
      host.select(itemId);
      return;
    }
    // 乱れた布団をタップしたら、整える（選んでいる物はそのまま）
    if (smooth(e, near)) return;
    if (itemId) {
      host.select(itemId);
      return;
    }
    host.drop(sel, t, null);
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && host.selected()) host.select(null);
  });

  return {
    refresh,
    dragClient: () => {
      const p = dragging();
      return p ? { x: p.lx, y: p.ly - (p.touch ? F.dragLiftTouchPx : 0) } : null;
    },
    cancel: () => {
      if (dragging()) host.dragEnd();
      press = null;
      pinch = null;
    },
  };
}
