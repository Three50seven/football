const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'scripts', 'utilities', 'utilities.js'), 'utf8');

function createScroller(reduceMotion = false) {
    function target() {
        const listeners = {};
        const attributes = {};
        const classes = new Set();
        return {
            classList: {
                add: name => classes.add(name),
                remove: name => classes.delete(name),
                toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
            },
            addEventListener(type, handler) { (listeners[type] ||= []).push(handler); },
            setAttribute(name, value) { attributes[name] = value; },
            getAttribute(name) { return attributes[name]; },
            fire(type, data = {}) {
                const event = {
                    type, preventDefault() { this.prevented = true; },
                    stopImmediatePropagation() { this.stopped = true; }, ...data
                };
                (listeners[type] || []).forEach(handler => handler(event));
                return event;
            },
            click() { this.fire('click'); }
        };
    }

    let time = 0;
    let frameId = 0;
    const frames = new Map();
    const window = target();
    window.matchMedia = () => ({ matches: reduceMotion });
    window.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
    window.cancelAnimationFrame = id => frames.delete(id);
    const element = target();
    element.parentElement = target();
    element.clientWidth = 300;
    element.clientHeight = 100;
    element.scrollWidth = 2000;
    let scroll = 300;
    Object.defineProperty(element, 'scrollLeft', {
        get: () => scroll,
        set: value => { scroll = Math.max(0, Math.min(1700, value)); }
    });
    element.getBoundingClientRect = () => ({ top: 0 });
    element.setPointerCapture = () => {};
    element.hasPointerCapture = () => false;
    element.scrollBy = options => { element.lastScroll = options; element.scrollLeft += options.left; };
    const previous = target();
    const next = target();
    const context = { window, performance: { now: () => time } };
    vm.runInNewContext(source, context);
    context.UTILITIES.initHorizontalScroller(element, { previousButton: previous, nextButton: next });
    function frame() {
        time += 16;
        const pending = [...frames.values()];
        frames.clear();
        pending.forEach(callback => callback(time));
    }
    frame();
    const pointer = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, clientX: 200, clientY: 40 };
    return {
        element, window, previous, next, frame,
        down(data) { element.fire('pointerdown', { ...pointer, ...data }); },
        move(x) { time += 16; window.fire('pointermove', { ...pointer, clientX: x }); },
        up(type = 'pointerup') { window.fire(type, pointer); },
        pause() { time += 100; }
    };
}

test('drag scrolls, blocks its click, and coasts to a stop within bounds', () => {
    const ui = createScroller();
    ui.down();
    ui.move(120);
    assert.equal(ui.element.scrollLeft, 380);
    ui.up();
    assert.equal(ui.element.fire('click', { detail: 1 }).stopped, true);
    ui.frame();
    assert.ok(ui.element.scrollLeft > 380);
    for (let i = 0; i < 200; i++) ui.frame();
    const stopped = ui.element.scrollLeft;
    ui.frame();
    assert.equal(ui.element.scrollLeft, stopped);
    assert.ok(stopped <= 1700);
    ui.down();
    ui.up();
    assert.equal(ui.element.fire('click', { detail: 1 }).stopped, undefined);
});

test('click jitter and keyboard activation do not get blocked; touch remains native', () => {
    const ui = createScroller();
    ui.down();
    ui.move(197);
    ui.up();
    assert.equal(ui.element.scrollLeft, 300);
    assert.equal(ui.element.fire('click', { detail: 1 }).stopped, undefined);
    ui.down();
    ui.move(120);
    ui.up();
    assert.equal(ui.element.fire('click', { detail: 0 }).stopped, undefined);
    ui.down({ pointerType: 'touch' });
    ui.move(50);
    assert.equal(ui.element.scrollLeft, 380);
});

test('paused release, cancellation, and reduced motion do not launch momentum', () => {
    for (const mode of ['paused', 'pointercancel', 'blur', 'reduced']) {
        const ui = createScroller(mode === 'reduced');
        ui.down();
        ui.move(120);
        if (mode === 'paused') ui.pause();
        ui.up(mode === 'pointercancel' || mode === 'blur' ? mode : 'pointerup');
        ui.frame();
        assert.equal(ui.element.scrollLeft, 380, mode);
    }
});

test('new pointer input and edge controls interrupt momentum; arrows support keys and boundaries', () => {
    const ui = createScroller(true);
    ui.element.scrollLeft = 0;
    ui.element.fire('scroll');
    ui.frame();
    assert.equal(ui.previous.getAttribute('aria-disabled'), 'true');
    ui.previous.click();
    assert.equal(ui.element.scrollLeft, 0);
    assert.equal(ui.next.fire('keydown', { key: ' ' }).prevented, true);
    assert.equal(ui.element.scrollLeft, 240);
    assert.equal(ui.element.lastScroll.behavior, 'instant');
    ui.element.fire('scroll');
    ui.frame();
    ui.previous.fire('keydown', { key: 'Enter' });
    assert.equal(ui.element.scrollLeft, 0);

    const moving = createScroller();
    moving.down();
    moving.move(120);
    moving.up();
    moving.frame();
    moving.down();
    const stopped = moving.element.scrollLeft;
    moving.frame();
    assert.equal(moving.element.scrollLeft, stopped);
    moving.up();
    moving.next.click();
    assert.equal(moving.element.lastScroll.behavior, 'smooth');
});
